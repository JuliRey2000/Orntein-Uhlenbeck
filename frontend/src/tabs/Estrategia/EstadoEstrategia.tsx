/**
 * ¿Se puede simular la estrategia con este par? (decisiones O5, O5a y A1).
 * - Sin par: estado vacío que lleva a «1. Universo y datos».
 * - Sin análisis: botón para analizar (con carga y error).
 * - OU no válido u otra razón que bloquea: «Estrategia bloqueada», con los motivos.
 * - Par que no es ✅ o con razones de descarte: banner «solo ilustrativo» con los motivos.
 */
import {
  Aviso,
  BannerIlustrativo,
  Boton,
  Cargando,
  EstadoPar,
  EstadoVacio,
  EtiquetaSintetico,
  MensajeError,
} from '@/components';
import { CODIGOS_QUE_BLOQUEAN_ESTRATEGIA, tituloCausa } from '@/lib/estados';
import { irAPestana } from '@/lib/pestanas';
import {
  selectAnalisisPar,
  selectEsSintetico,
  selectEtiquetaPar,
  selectParCompleto,
  useLab,
  useOperacion,
} from '@/store';

import { ExplicacionPeriodoReservado } from './ExplicacionPeriodoReservado';

export function EstadoEstrategia() {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const analisis = useLab(selectAnalisisPar);
  const desactualizado = useLab((s) => s.analisisDesactualizado);
  const sintetico = useLab(selectEsSintetico);
  const analizar = useLab((s) => s.analizar);
  const { cargando, error } = useOperacion('analizar');

  if (!parCompleto) {
    return (
      <EstadoVacio titulo="Primero elige un par en Universo y datos…" pestana="universo">
        Carga un par (o genera uno SINTÉTICO) y analízalo. Mientras tanto puedes leer las reglas y
        preparar los parámetros: se aplicarán al próximo análisis y backtest.
      </EstadoVacio>
    );
  }

  const botonAnalizar = (
    <Boton variante="primario" cargando={cargando} onClick={() => void analizar()}>
      {analisis ? 'Volver a analizar el par' : 'Analizar el par'}
    </Boton>
  );

  return (
    <div className="space-y-3" data-testid="estado-estrategia">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">Par: {etiquetaPar}</span>
        {sintetico && <EtiquetaSintetico tamano="sm" />}
        {analisis && <EstadoPar estado={analisis.status} compacto />}
      </div>

      {cargando && <Cargando texto="Analizando el par (formación y validación)…" />}
      <MensajeError
        error={error}
        titulo="No se pudo analizar el par"
        onReintentar={() => void analizar()}
      />
      <ExplicacionPeriodoReservado error={error} />

      {!analisis && !cargando && (
        <Aviso tono="info" titulo="El par todavía no se ha analizado">
          <p>
            La estrategia usa el z-score del spread, que solo existe si el ajuste OU de la formación
            es válido. Analiza el par para saber si se puede simular.
          </p>
          <div className="mt-2">{botonAnalizar}</div>
        </Aviso>
      )}

      {analisis && <Veredicto />}

      {analisis && desactualizado && (
        <Aviso
          tono="advertencia"
          titulo="Cambiaste la estrategia o los costes después del análisis"
        >
          <p>
            El estado del par y la estadística siguen valiendo, pero las razones que dependen de la
            simulación (por ejemplo, «los costes superan el PnL bruto en validación») pueden haber
            cambiado. Vuelve a analizar o ejecuta el backtest con los parámetros nuevos.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {botonAnalizar}
            <Boton onClick={() => irAPestana('backtest')}>Ir a 6. Backtest y riesgo</Boton>
          </div>
        </Aviso>
      )}
    </div>
  );
}

function Veredicto() {
  const analisis = useLab(selectAnalisisPar);
  if (!analisis) return null;

  if (!analisis.strategy_allowed) {
    const bloquean = analisis.discard_reasons.filter((r) =>
      CODIGOS_QUE_BLOQUEAN_ESTRATEGIA.has(r.code),
    );
    return (
      <div data-testid="estrategia-bloqueada">
        <Aviso tono="error" titulo="Estrategia bloqueada para este par">
          <p>
            La estrategia compara el spread con su referencia estadística en unidades de σ_eq (el
            z-score). Sin un modelo OU válido no hay μ ni σ_eq, así que no hay z ni señales: el
            backtest no simulará operaciones. Puedes revisar las reglas y los parámetros para
            aprender, pero no hay nada que simular con este par.
          </p>
          {bloquean.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {bloquean.map((r, i) => (
                <li key={`${r.code}-${i}`}>
                  <strong>{tituloCausa(r.code)}.</strong> {r.message}
                </li>
              ))}
            </ul>
          )}
        </Aviso>
      </div>
    );
  }

  if (analisis.illustrative_only) {
    return (
      <div className="space-y-2" data-testid="estrategia-ilustrativa">
        <BannerIlustrativo
          banner={analisis.illustrative_banner}
          motivos={analisis.illustrative_reasons}
        />
        <p className="text-sm text-tinta-suave">
          Se puede simular, pero el resultado no es evidencia de nada: sirve para ver cómo se
          comporta (y cómo falla) la estrategia en un par que no superó los filtros.
        </p>
      </div>
    );
  }

  return (
    <Aviso tono="info" titulo="La estrategia se puede simular con este par">
      <p>
        El OU de la formación es válido y no aparece ninguna razón de descarte. Eso describe la
        ventana evaluada, no promete nada fuera de ella: la validación (pestaña 6) y, una sola vez,
        la prueba dentro de un estudio dirán cómo se comportó con datos que no se usaron para
        estimar el modelo.
      </p>
    </Aviso>
  );
}
