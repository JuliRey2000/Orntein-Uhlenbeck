"""Meta: estado del servicio, proveedores, ejemplos, proxies sugeridos y glosario.

CONTRATO:
- GET /health → HealthOut {status: "ok", version, code_version (git_version()), disclaimer}.
- GET /providers → list[ProviderOut] {name, label, description (español), kind, is_default,
  synthetic, notices}. NUNCA incluye claves ni valores de entorno: solo se leen ``name`` y
  ``description`` de cada proveedor, y si la descripción contuviera el valor de un atributo o de
  una variable de entorno con aspecto de secreto (key, secret, token, password…) se oculta.
- GET /examples → list[ExampleOut] (mrlab.data.presets.PRESET_PAIRS), cada uno indicando si es
  sintético y si su proveedor está habilitado.
- GET /proxies → list[ProxySuggestionOut] (mrlab.data.proxies.PROXY_SUGGESTIONS).
- GET /glossary → textos de conceptos para tooltips del frontend. ``terms`` (fase 4, decisión
  H23): conceptos del ranking, del avance por ventanas, de la recalibración de β y de la rejilla
  de umbrales, por id estable → GlossaryTermOut {term, definition, related}. ``related`` solo
  nombra ids de ``terms`` y los enlaces van en los dos sentidos («avance_por_ventanas» ↔
  «walk_forward»). Las cifras salen de las constantes del núcleo (504/126, 252/21, K ≤ 192…).
"""

from __future__ import annotations

import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from mrlab import DISCLAIMER, __version__
from mrlab.analysis.pair_pipeline import STATUS_LABELS
from mrlab.analysis.ranking import MAX_UNIVERSE_SERIES, MIN_UNIVERSE_SERIES
from mrlab.analysis.thresholds import (
    DEFAULT_ENTRY_VALUES,
    DEFAULT_EXIT_VALUES,
    HIGHEST_LABEL,
    MIN_TRADES_FOR_HIGHEST,
    expected_max_normal,
)
from mrlab.analysis.walkforward import WF_ESTIMATION_OBS, WF_EVALUATION_OBS
from mrlab.api.errors import PERMISSION_ADVICE
from mrlab.api.openapi_models import ExampleOut, ProxySuggestionOut
from mrlab.api.schemas import ERROR_RESPONSES
from mrlab.api.state import AppState, get_state
from mrlab.backtest.costs import DIVIDENDS_NOTE
from mrlab.backtest.engine import EXECUTION_CONVENTION
from mrlab.backtest.metrics import METRIC_HELP
from mrlab.data.presets import PRESET_PAIRS
from mrlab.data.providers.csv_provider import CSVProvider
from mrlab.data.providers.synthetic import SYNTHETIC_NOTE, SyntheticProvider
from mrlab.data.providers.yahoo import YAHOO_NOTICE
from mrlab.data.proxies import PROXY_SUGGESTIONS
from mrlab.domain.models import PRICE_TYPE_LABELS
from mrlab.reporting.run_config import MAX_GRID_CELLS, git_version
from mrlab.stats.correlation import CONCEPTS
from mrlab.stats.integration import INTEGRATION_LABELS
from mrlab.stats.multitest import FDR_EXPLANATION
from mrlab.strategy.params import BetaRecalibration

router = APIRouter(tags=["meta"])

OK = "Respuesta correcta."

#: Nombres de atributo o de variable de entorno que pueden contener secretos.
_SECRET_NAME = re.compile(r"key|secret|token|passw|credential|auth", re.IGNORECASE)
_MIN_SECRET_LEN = 8
_MAX_DESCRIPTION = 500
HIDDEN = "[oculto]"

PROVIDER_LABELS = {"yahoo": "Yahoo Finance", "csv": "Archivos CSV", "synthetic": "Datos SINTÉTICOS"}
CSV_NOTICE = (
    "Moneda, clase de activo y tipo de precio los declara el usuario al cargar el archivo. Un CSV "
    "con la columna tipo_datos = SINTETICO o con nombre SINTETICO_… se trata como SINTÉTICO."
)
CORRELATION_NOTE = (
    "La correlación es un filtro exploratorio opcional: nunca prueba la cointegración. Dos activos "
    "muy correlacionados pueden no estar cointegrados, y al revés."
)


class HealthOut(BaseModel):
    """Estado del servicio y versión del código."""

    status: Literal["ok", "degradado"] = Field(
        "ok",
        description=(
            "«ok» si el servicio responde y puede escribir en sus carpetas de datos; «degradado» "
            "si alguna no se puede escribir (ver «problems»): cargar datos, subir archivos o "
            "crear estudios fallaría."
        ),
    )
    problems: list[str] = Field(
        default_factory=list, description="Problemas detectados, en español (vacío si «ok»)."
    )
    version: str = Field(description="Versión del laboratorio.")
    code_version: str = Field(
        description=(
            "Versión del código: hash de git (con «-dirty» si hay cambios sin confirmar), la "
            "variable GIT_COMMIT en Docker, o «desconocido»."
        )
    )
    disclaimer: str = Field(DISCLAIMER, description="Aviso educativo obligatorio.")


class ProviderOut(BaseModel):
    """Proveedor de datos habilitado (sin claves ni variables de entorno)."""

    name: str = Field(description="Nombre del proveedor (se usa en las peticiones).")
    label: str = Field(description="Nombre para mostrar.")
    description: str = Field(description="Descripción en español.")
    kind: Literal["en_linea", "archivo", "sintetico"] = Field(
        description=(
            "«en_linea»: descarga datos de un servicio externo; «archivo»: CSV cargado por el "
            "usuario; «sintetico»: datos generados con semilla (nunca históricos)."
        )
    )
    is_default: bool = Field(description="True si es el proveedor por defecto.")
    synthetic: bool = Field(description="True si el proveedor genera datos SINTÉTICOS.")
    notices: list[str] = Field(
        default_factory=list, description="Avisos para mostrar junto al proveedor (en español)."
    )


class GlossaryTermOut(BaseModel):
    """Concepto del glosario: nombre para mostrar, definición breve y conceptos relacionados."""

    term: str = Field(description="Nombre del concepto para mostrar, en español.")
    definition: str = Field(
        description=(
            "Definición breve en español: la intuición y lo que el laboratorio hace con el "
            "concepto (las fórmulas y los ejemplos numéricos están en la pestaña Aprende)."
        )
    )
    related: list[str] = Field(
        description=(
            "Ids de otros conceptos de «terms» relacionados con este, para enlazarlos (el enlace "
            "va en los dos sentidos)."
        )
    )


# --------------------------------------------------------------------------- glosario (fase 4)

_E, _V = WF_ESTIMATION_OBS, WF_EVALUATION_OBS
_RECAL = BetaRecalibration()
_GRID_K = len(DEFAULT_ENTRY_VALUES) * len(DEFAULT_EXIT_VALUES)


def _es(x: float, digits: int = 2) -> str:
    """Número con coma decimal (convención de los textos en español)."""
    return f"{x:.{digits}f}".replace(".", ",")


#: Conceptos nuevos de la fase 4 (decisión H23), por id estable. Definiciones breves, sin
#: lenguaje promocional; «avance por ventanas» y «walk-forward» se enlazan entre sí (F.4).
PHASE4_TERMS: dict[str, GlossaryTermOut] = {
    "ranking_universo": GlossaryTermOut(
        term="Ranking de un universo",
        definition=(
            f"Analiza todos los pares de un conjunto de {MIN_UNIVERSE_SERIES} a "
            f"{MAX_UNIVERSE_SERIES} series con la misma configuración y las mismas fechas de "
            "corte, corrige los p-values con la familia de todos los pares y ordena los pares "
            "con evidencia de cointegración por el puntaje compuesto. Solo usa formación y "
            "validación: el periodo de prueba no interviene. El orden resume la evidencia "
            "estadística y la calidad del modelo en esos datos; no es una recomendación de "
            "operar ningún par ni una predicción de resultados."
        ),
        related=["puntaje_compuesto", "familia_fdr_universo", "validacion_optimista"],
    ),
    "puntaje_compuesto": GlossaryTermOut(
        term="Puntaje compuesto",
        definition=(
            "Suma ponderada de seis componentes entre 0 y 1, con pesos visibles y editables que "
            "suman 1: cointegración (p ajustado en el universo), estabilidad por ventanas, vida "
            "media, calidad del OU, costes de ida y vuelta frente al recorrido del spread y "
            "Sharpe de validación. Nunca usa el PnL retrospectivo ni el periodo de prueba. Sirve "
            "para ordenar y no es una recomendación: con otros pesos el orden cambia, y un "
            "puesto alto no dice cómo se comportará el par fuera de la muestra."
        ),
        related=["ranking_universo", "validacion_optimista"],
    ),
    "familia_fdr_universo": GlossaryTermOut(
        term="Familia FDR del universo",
        definition=(
            "Conjunto de pruebas que se corrigen juntas en un ranking: Engle–Granger de cada par "
            "en sus dos direcciones, m = 2 × pares de la familia. Cuantas más hipótesis se "
            "prueban, más fácil es que alguna parezca significativa por azar, así que el p "
            "ajustado de un par en el universo suele ser mayor que el de ese mismo par probado "
            "solo (m = 2). No siempre: con Benjamini–Hochberg depende de toda la familia y, si "
            "hay muchas otras señales fuertes, puede salir incluso algo menor que el aislado. La "
            "corrección busca limitar la proporción esperada de falsos "
            "descubrimientos (FDR) en toda la familia; los pares que comparten una serie no son "
            "independientes, y con dependencia fuerte Benjamini–Yekutieli es más conservador. "
            "Quedan fuera, con su motivo, los pares sin Engle–Granger, colineales o con p no "
            "calculable. Al abrir un par desde el ranking se conserva su familia, para que su "
            "estado coincida con el de la tabla."
        ),
        related=["ranking_universo"],
    ),
    "avance_por_ventanas": GlossaryTermOut(
        term="Avance por ventanas",
        definition=(
            "Repite estimación y simulación a lo largo del tiempo: cada ventana vuelve a estimar "
            f"la dirección, α, β y el OU con {_E} observaciones (la ventana de estimación) y "
            f"simula las {_V} siguientes (el tramo de evaluación) con esos parámetros fijos; "
            f"después avanza {_V} observaciones. Cada tramo empieza sin posición y con el "
            "capital inicial, y solo usa datos anteriores a él. Recorre formación y validación: "
            "el periodo de prueba sigue reservado. En inglés se llama walk-forward. No corrige "
            "la selección: si el par o sus umbrales se eligieron mirando estos datos, el "
            "resultado sigue siendo optimista."
        ),
        related=[
            "walk_forward",
            "ventana_estimacion",
            "tramo_evaluacion",
            "fin_de_ventana",
            "beta_recalibrado",
        ],
    ),
    "walk_forward": GlossaryTermOut(
        term="Walk-forward",
        definition=(
            "Nombre en inglés del avance por ventanas, el que usan la especificación (sección "
            "8.3) y la bibliografía. En el laboratorio se llama «avance por ventanas»: ver ese "
            "concepto."
        ),
        related=["avance_por_ventanas"],
    ),
    "ventana_estimacion": GlossaryTermOut(
        term="Ventana de estimación",
        definition=(
            f"Las {_E} observaciones (unos dos años de sesiones de bolsa) con las que cada "
            "ventana del avance decide: integración, Engle–Granger con la dirección elegida de "
            "nuevo, α y β por MCO y el OU. Si el OU no es válido en esa ventana, el tramo "
            f"siguiente no opera y muestra su causa. Con {_E} observaciones, en lugar de toda la "
            "formación, las pruebas tienen menos potencia: una ventana sin operar no prueba que "
            "la relación se haya roto."
        ),
        related=["avance_por_ventanas", "tramo_evaluacion"],
    ),
    "tramo_evaluacion": GlossaryTermOut(
        term="Tramo de evaluación",
        definition=(
            f"Las {_V} observaciones que siguen a una ventana de estimación, simuladas con los "
            "parámetros ya estimados, sin volver a estimar nada; se numeran T1, T2… La "
            "especificación (sección 8.3) llama «prueba» a estos tramos, pero el laboratorio "
            "reserva esa palabra para el periodo final que solo se ejecuta una vez, dentro de un "
            "estudio: los tramos caen dentro de formación y validación. No es el tramo de "
            "recalibración de β (cada bloque de sesiones con su propio β)."
        ),
        related=["avance_por_ventanas", "ventana_estimacion", "fin_de_ventana"],
    ),
    "fin_de_ventana": GlossaryTermOut(
        term="Fin de ventana",
        definition=(
            "Condición de salida del avance por ventanas: una posición que sigue abierta se "
            "cierra el último día del tramo de evaluación (la orden se decide el penúltimo día y "
            "se ejecuta el último, con sus costes), y en los tres últimos días no se deciden "
            "entradas nuevas. Así cada tramo termina sin posición y los tramos no dependen unos "
            "de otros."
        ),
        related=["tramo_evaluacion", "avance_por_ventanas"],
    ),
    "beta_recalibrado": GlossaryTermOut(
        term="Recalibración de β por tramos",
        definition=(
            "Opción del backtest de validación y prueba: cada "
            f"{_RECAL.every} sesiones (por defecto) se vuelven a estimar α, β y el OU del spread "
            f"con las {_RECAL.window} observaciones anteriores (solo datos pasados), y se aplican "
            "desde el día siguiente: cada bloque de sesiones con su propio β es un tramo de "
            "recalibración (no confundir con el tramo de evaluación del avance por ventanas). "
            "Cada tramo de recalibración tiene su propio spread y su propio OU, así que la serie "
            "completa no es un único proceso OU: la vida media y las bandas de la formación, que "
            "usa siempre el β fijo, se refieren a ese β. Un tramo de recalibración solo exige "
            "0 < b̂ < 1; si no lo cumple, la posición se cierra (motivo de salida «Recalibración "
            "de β»). Un tramo de recalibración válido no prueba que la relación siga viva: la "
            "evidencia de cointegración del par sigue siendo la de la formación. No se combina "
            "con el z móvil ni con el avance por ventanas, que ya re-estima β en cada ventana."
        ),
        related=["rebalanceo", "avance_por_ventanas"],
    ),
    "rebalanceo": GlossaryTermOut(
        term="Rebalanceo",
        definition=(
            "Ajuste de una posición abierta cuando β cambia en una recalibración: se mantiene la "
            "cantidad de la pierna dependiente (y, la que se explica en la dirección elegida en "
            "la formación, que puede ser A o B) y se compra o se vende la diferencia de la "
            "independiente (x) hasta cubrir con el β nuevo: q_x* = −β_k·q_y·P_y/P_x con spread "
            "logarítmico (−β_k·q_y con precios). El ajuste se decide al cierre del primer día "
            "del tramo nuevo y se ejecuta al cierre siguiente, como toda orden del motor. Cada "
            "rebalanceo paga comisión y slippage como cualquier orden; esos costes forman parte "
            "de los de la operación y se muestran también aparte para comparar el β fijo con el "
            "recalibrado."
        ),
        related=["beta_recalibrado"],
    ),
    "rejilla_umbrales": GlossaryTermOut(
        term="Rejilla de umbrales",
        definition=(
            "Simula en la validación cada combinación de umbrales de entrada, salida y stop (por "
            f"defecto {len(DEFAULT_ENTRY_VALUES)} × {len(DEFAULT_EXIT_VALUES)} = {_GRID_K}; como "
            f"mucho {MAX_GRID_CELLS}) con los parámetros estimados en formación, y muestra el "
            "Sharpe de validación de cada una. La celda del valor más alto entre las de al menos "
            f"{MIN_TRADES_FOR_HIGHEST} operaciones se llama «{HIGHEST_LABEL}»: es el máximo de K "
            "intentos, no un valor verdadero. La rejilla nunca aplica nada ni mira la prueba: "
            "usar unos umbrales es una decisión del usuario, que queda registrada."
        ),
        related=["sesgo_seleccion_rejilla", "procedencia_umbrales", "validacion_optimista"],
    ),
    "sesgo_seleccion_rejilla": GlossaryTermOut(
        term="Sesgo de selección de la rejilla",
        definition=(
            "Elegir el mayor de K resultados premia el azar: aunque ninguna combinación tuviera "
            "ventaja real, el máximo de K Sharpe con ruido sale positivo. Si las combinaciones "
            "fueran independientes, el máximo esperado por azar sería E[máx de K normales] × el "
            "error estándar del Sharpe (≈ 1/√años de validación); con K = "
            f"{_GRID_K}, E[máx] ≈ {_es(expected_max_normal(_GRID_K))}. Las celdas vecinas "
            "están muy correlacionadas, así que es una cota superior orientativa. La única "
            "medida honesta es la prueba de un estudio."
        ),
        related=["rejilla_umbrales", "validacion_optimista"],
    ),
    "procedencia_umbrales": GlossaryTermOut(
        term="Procedencia de los umbrales",
        definition=(
            "Registro que acompaña a unos umbrales elegidos con la rejilla: el par en el que se "
            "ajustaron, cuántas combinaciones se probaron (K), la celda elegida y si después se "
            "editaron a mano. Viaja con la configuración (run_config.json, estudios y ranking) "
            "sin cambiar su hash, y con él el servidor avisa de que la validación de ese par es "
            "optimista; en otro par, avisa de que los umbrales no son los de partida. Lo borran "
            "restaurar los umbrales por defecto, aplicar otra rejilla o cargar otra "
            "configuración."
        ),
        related=["rejilla_umbrales", "validacion_optimista"],
    ),
    "validacion_optimista": GlossaryTermOut(
        term="Validación optimista",
        definition=(
            "La validación deja de ser una medida independiente cuando se usa para elegir: el "
            "par (en un ranking, cuyo puntaje incluye el Sharpe de validación) o sus umbrales "
            "(en la rejilla). Lo elegido tiende a dar en esos datos un resultado más alto que el "
            "que dará con datos nuevos, y las dos selecciones se acumulan. El servidor lo avisa "
            "en el análisis, el backtest, el LEEME y el informe. La única medida honesta es la "
            "prueba de un estudio, que se ejecuta una sola vez."
        ),
        related=[
            "ranking_universo",
            "puntaje_compuesto",
            "rejilla_umbrales",
            "sesgo_seleccion_rejilla",
            "procedencia_umbrales",
        ],
    ),
}


class GlossaryOut(BaseModel):
    """Textos en español para tooltips y explicaciones."""

    disclaimer: str = Field(DISCLAIMER, description="Aviso educativo obligatorio.")
    concepts: dict[str, str] = Field(
        description="Correlación, cointegración y aptitud para OU: tres conceptos distintos."
    )
    correlation_note: str = Field(description="La correlación nunca prueba la cointegración.")
    fdr_explanation: str = Field(description="Por qué se ajustan los p-values (FDR).")
    status_labels: dict[str, str] = Field(description="Etiqueta de cada estado posible de un par.")
    integration_labels: dict[str, str] = Field(
        description="Interpretación combinada ADF + KPSS de cada serie."
    )
    price_type_labels: dict[str, str] = Field(description="Etiqueta de cada tipo de precio.")
    metric_help: dict[str, str] = Field(description="Ayuda de una línea por métrica del backtest.")
    execution_convention: str = Field(description="Convención de ejecución (señal t, orden t+1).")
    dividends_note: str = Field(description="Por qué los dividendos no se suman aparte.")
    yahoo_notice: str = Field(description="Aviso sobre Yahoo Finance (fuente no oficial).")
    synthetic_note: str = Field(description="Aviso que acompaña a todo dato SINTÉTICO.")
    terms: dict[str, GlossaryTermOut] = Field(
        description=(
            "Conceptos del ranking de un universo, del avance por ventanas (walk-forward), de la "
            "recalibración de β y de la rejilla de umbrales, por id estable (p. ej. "
            "«avance_por_ventanas»), en el orden en que conviene leerlos."
        )
    )


# --------------------------------------------------------------------------- helpers


@lru_cache(maxsize=1)
def _code_version() -> str:
    """Versión del código en ejecución (se calcula una vez por proceso)."""
    return git_version()


def _secret_values(provider: Any) -> list[str]:
    """Valores de atributos y variables de entorno cuyo nombre parece de un secreto."""
    values: list[str] = []
    sources: list[dict[str, Any]] = [dict(os.environ)]
    for source in (vars(type(provider)), getattr(provider, "__dict__", {})):
        sources.append(dict(source))
    for source in sources:
        for name, value in source.items():
            if (
                isinstance(name, str)
                and _SECRET_NAME.search(name)
                and isinstance(value, str)
                and len(value.strip()) >= _MIN_SECRET_LEN
            ):
                values.append(value.strip())
    return sorted(set(values), key=len, reverse=True)


def safe_description(provider: Any) -> str:
    """Descripción del proveedor sin secretos (y acotada)."""
    raw = getattr(provider, "description", "")
    text = raw.strip() if isinstance(raw, str) else ""
    for secret in _secret_values(provider):
        text = text.replace(secret, HIDDEN)
    if len(text) > _MAX_DESCRIPTION:
        text = text[: _MAX_DESCRIPTION - 1] + "…"
    return text


def _kind(provider: Any) -> Literal["en_linea", "archivo", "sintetico"]:
    if isinstance(provider, SyntheticProvider):
        return "sintetico"
    if isinstance(provider, CSVProvider):
        return "archivo"
    return "en_linea"


def _notices(name: str, kind: str) -> list[str]:
    if name == "yahoo":
        return [YAHOO_NOTICE, DIVIDENDS_NOTE]
    if kind == "sintetico":
        return [SYNTHETIC_NOTE]
    if kind == "archivo":
        return [CSV_NOTICE]
    return [
        "Fuente de datos externa: puede fallar o limitar peticiones; los datos se guardan "
        "en la caché local para poder reproducir cada análisis."
    ]


# --------------------------------------------------------------------------- endpoints


@router.get(
    "/health",
    response_model=HealthOut,
    summary="Estado del servicio",
    description=(
        "Comprueba que la API responde y que puede escribir en sus carpetas de datos (caché, "
        "estudios y archivos subidos), y devuelve la versión del laboratorio y del código. Si "
        "alguna carpeta no se puede escribir, «status» es «degradado» y «problems» explica qué "
        "hacer (la comprobación de Docker marca entonces el contenedor como no saludable)."
    ),
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def health(state: AppState = Depends(get_state)) -> HealthOut:
    problems = folder_problems(state.settings)
    return HealthOut(
        status="degradado" if problems else "ok",
        problems=problems,
        version=__version__,
        code_version=_code_version(),
    )


#: Carpetas de datos que la API necesita escribir, con su etiqueta para el usuario.
DATA_FOLDERS = (
    ("cache_dir", "[caché del servidor]"),
    ("studies_dir", "[estudios del servidor]"),
    ("uploads_dir", "[archivos subidos al servidor]"),
)


def _writable(path: Path) -> bool:
    """¿Se puede escribir en ``path`` (o crearla)? Sin crear nada (decisión F20)."""
    current = path
    while not current.exists():
        if current.parent == current:
            return False
        current = current.parent
    return current.is_dir() and os.access(current, os.W_OK | os.X_OK)


def folder_problems(settings: Any) -> list[str]:
    """Carpetas de datos en las que el proceso no puede escribir (decisión F35)."""
    problems = []
    for attr, label in DATA_FOLDERS:
        if not _writable(Path(getattr(settings, attr))):
            problems.append(f"No se puede escribir en la carpeta {label}. {PERMISSION_ADVICE}")
    return problems


@router.get(
    "/providers",
    response_model=list[ProviderOut],
    summary="Proveedores de datos",
    description=(
        "Lista los proveedores habilitados con su descripción y avisos (p. ej. que Yahoo Finance "
        "es una fuente gratuita no oficial). Nunca incluye claves de API ni variables de entorno."
    ),
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def providers(state: AppState = Depends(get_state)) -> list[ProviderOut]:
    out: list[ProviderOut] = []
    for name in state.registry.names():
        provider = state.registry.get(name)
        kind = _kind(provider)
        out.append(
            ProviderOut(
                name=name,
                label=PROVIDER_LABELS.get(name, name),
                description=safe_description(provider),
                kind=kind,
                is_default=name == state.registry.default_name,
                synthetic=kind == "sintetico",
                notices=_notices(name, kind),
            )
        )
    return out


@router.get(
    "/examples",
    response_model=list[ExampleOut],
    summary="Pares de ejemplo",
    description=(
        "Pares precargados para empezar (KO/PEP, SPY/GLD, QQQ/BTC-USD, XOM/CVX y un par "
        "SINTÉTICO). No se asume que ninguno esté cointegrado: hay que comprobarlo con el análisis."
    ),
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def examples(state: AppState = Depends(get_state)) -> list[ExampleOut]:
    enabled = set(state.registry.names())
    return [ExampleOut(**p.model_dump(), available=p.provider in enabled) for p in PRESET_PAIRS]


@router.get(
    "/proxies",
    response_model=list[ProxySuggestionOut],
    summary="Proxies ejecutables sugeridos",
    description=(
        "Índices y futuros no ejecutables con el instrumento sugerido para simular. La sugerencia "
        "nunca se aplica en silencio: el usuario debe elegir el proxy."
    ),
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def proxies() -> list[ProxySuggestionOut]:
    return [ProxySuggestionOut(**s.model_dump()) for s in PROXY_SUGGESTIONS.values()]


@router.get(
    "/glossary",
    response_model=GlossaryOut,
    summary="Glosario",
    description=(
        "Textos en español de conceptos, estados y métricas (para tooltips). «terms» reúne los "
        "conceptos del ranking, del avance por ventanas, de la recalibración de β y de la rejilla "
        "de umbrales, cada uno con su nombre, su definición y los ids de los conceptos "
        "relacionados."
    ),
    response_description=OK,
    responses={500: ERROR_RESPONSES[500]},
)
def glossary() -> GlossaryOut:
    return GlossaryOut(
        concepts=dict(CONCEPTS),
        correlation_note=CORRELATION_NOTE,
        fdr_explanation=FDR_EXPLANATION,
        status_labels={str(k): v for k, v in STATUS_LABELS.items()},
        integration_labels=dict(INTEGRATION_LABELS),
        price_type_labels={str(k): v for k, v in PRICE_TYPE_LABELS.items()},
        metric_help=dict(METRIC_HELP),
        execution_convention=EXECUTION_CONVENTION,
        dividends_note=DIVIDENDS_NOTE,
        yahoo_notice=YAHOO_NOTICE,
        synthetic_note=SYNTHETIC_NOTE,
        terms={key: term.model_copy(deep=True) for key, term in PHASE4_TERMS.items()},
    )
