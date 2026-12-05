/**
 * Pestaña «4. Spread y modelo OU» (secciones 5, 6 y 17 de la especificación).
 *
 * Con el análisis de /api/pairs/analyze muestra, solo con la formación: α y β del spread,
 * la validez del OU (AR(1) + ADF, decisión O7), el spread de formación y validación (nunca
 * la prueba, F5) y, SOLO si el OU es válido, μ y las bandas μ ± 1·σ_eq y μ ± 2·σ_eq, λ, la
 * vida media, σ, σ_eq, el z-score fijo, el pronóstico a 1, 5 y 20 días, el diagnóstico de
 * residuos, la estabilidad por ventanas y la diferencia entre bandas, intervalos e
 * incertidumbre de parámetros. Con un OU no válido, un aviso claro y nada de eso.
 */
import { esOUValido } from '@/api';
import {
  Aviso,
  Boton,
  Cargando,
  EstadoPar,
  EstadoVacio,
  EtiquetaSintetico,
  IndiceSecciones,
  ListaAvisos,
  MensajeError,
  Seccion,
  type EntradaIndice,
} from '@/components';
import {
  DEFECTOS_ANALISIS,
  selectAnalisisPar,
  selectEsSintetico,
  selectEtiquetaPar,
  selectParCompleto,
  useLab,
  useOperacion,
} from '@/store';

import { BandasIntervalos } from './BandasIntervalos';
import { EstabilidadOU } from './EstabilidadOU';
import { GraficoSpread } from './GraficoSpread';
import { HedgeRatio } from './HedgeRatio';
import { ParametrosOU } from './ParametrosOU';
import { Pronostico } from './Pronostico';
import { Residuos } from './Residuos';
import { avisosSinRepetir } from './utilidades';
import { ValidezOU } from './ValidezOU';
import { ZScore } from './ZScore';

const ENTRADAS_BASE: readonly EntradaIndice[] = [
  { id: 'ou-hedge', texto: '1. α y β' },
  { id: 'ou-validez', texto: '2. ¿Es un OU?' },
  { id: 'ou-spread', texto: '3. Spread' },
];

const ENTRADAS_OU_VALIDO: readonly EntradaIndice[] = [
  ...ENTRADAS_BASE,
  { id: 'ou-parametros', texto: '4. Parámetros y vida media' },
  { id: 'ou-zscore', texto: '5. z-score' },
  { id: 'ou-pronostico', texto: '6. Pronóstico' },
  { id: 'ou-residuos', texto: '7. Residuos' },
  { id: 'ou-estabilidad', texto: '8. Estabilidad' },
  { id: 'ou-bandas-intervalos', texto: '9. Bandas e intervalos' },
];

function SinAnalisis() {
  const etiquetaPar = useLab(selectEtiquetaPar);
  const sintetico = useLab(selectEsSintetico);
  const analizar = useLab((s) => s.analizar);
  const limpiarError = useLab((s) => s.limpiarError);
  const { cargando, error } = useOperacion('analizar');
  return (
    <Seccion
      id="ou-analizar"
      titulo="Analizar el par"
      descripcion={
        <p>
          El spread y el modelo OU salen del mismo análisis que la pestaña «3. Cointegración y
          ranking»: se estiman solo con la formación y con los parámetros del análisis que hayas
          elegido allí.
        </p>
      }
      acciones={
        <>
          {sintetico && <EtiquetaSintetico />}
          <Boton
            variante="primario"
            cargando={cargando}
            onClick={() => void analizar()}
            data-testid="boton-analizar-ou"
          >
            Analizar el par
          </Boton>
        </>
      }
    >
      <p className="text-sm">
        <span className="font-medium">Par actual: </span>
        <span className="font-semibold">{etiquetaPar}</span>
      </p>
      {cargando && <Cargando texto="Analizando el par (pruebas, spread y OU)…" />}
      <MensajeError
        error={error}
        titulo="No se pudo analizar el par"
        onReintentar={() => void analizar()}
        onCerrar={() => limpiarError('analizar')}
      />
      {!cargando && !error && (
        <Aviso tono="info" titulo="Todavía no hay un análisis de este par">
          Pulsa «Analizar el par» para estimar α, β y el modelo OU.
        </Aviso>
      )}
    </Seccion>
  );
}

export default function SpreadOU() {
  const parCompleto = useLab(selectParCompleto);
  const analisis = useLab(selectAnalisisPar);
  const sintetico = useLab(selectEsSintetico);
  const configAnalisis = useLab((s) => s.analisis?.config.analysis ?? null);
  const { cargando } = useOperacion('analizar');

  if (!parCompleto) {
    return (
      <Seccion titulo="Spread y modelo OU" id="ou-vacio">
        <EstadoVacio titulo="Primero elige un par en Universo y datos…" pestana="universo">
          El spread y el modelo de Ornstein–Uhlenbeck se construyen sobre un par: elige o genera uno
          (por ejemplo, un par SINTÉTICO sin internet) y analízalo.
        </EstadoVacio>
      </Seccion>
    );
  }

  if (!analisis) return <SinAnalisis />;

  const ou = analisis.ou;
  const valido = esOUValido(ou);
  const bandas = valido ? (analisis.bands ?? null) : null;
  const spreadType = analisis.hedge?.spread_type ?? configAnalisis?.spread_type ?? 'log';
  const vidaMediaMax = configAnalisis?.half_life_max ?? DEFECTOS_ANALISIS.half_life_max;
  const vidaMediaMin = configAnalisis?.half_life_min ?? DEFECTOS_ANALISIS.half_life_min;
  const avisosGenerales = avisosSinRepetir(analisis.warnings ?? [], [
    ...(ou?.warnings ?? []),
    ...(analisis.hedge?.warnings ?? []),
    analisis.residuals?.message,
  ]);

  return (
    <>
      <IndiceSecciones entradas={valido ? ENTRADAS_OU_VALIDO : ENTRADAS_BASE} />
      <Seccion
        id="ou-estado"
        titulo="Estado del par"
        acciones={sintetico ? <EtiquetaSintetico /> : undefined}
      >
        {cargando && <Cargando texto="Actualizando el análisis…" />}
        <div data-testid="estado-par-ou">
          <EstadoPar estado={analisis.status} causas={analisis.causes} />
        </div>
        <p className="text-xs text-tinta-suave">
          Las pruebas de cointegración y los parámetros del análisis están en «3. Cointegración y
          ranking». Las razones de descarte para operar, en el panel lateral.
        </p>
      </Seccion>
      <HedgeRatio hedge={analisis.hedge} sintetico={sintetico} />
      <ValidezOU ou={ou} sintetico={sintetico} />
      <GraficoSpread analisis={analisis} sintetico={sintetico} />
      {valido && (
        <>
          <ParametrosOU
            ou={ou}
            spreadType={spreadType}
            vidaMediaMax={vidaMediaMax}
            vidaMediaMin={vidaMediaMin}
            descartes={analisis.discard_reasons}
            sintetico={sintetico}
          />
          {bandas ? (
            <ZScore analisis={analisis} bandas={bandas} sintetico={sintetico} />
          ) : (
            <Seccion id="ou-zscore" titulo="5. z-score con μ y σ_eq fijos de la formación">
              <p className="text-sm text-tinta-suave" data-testid="zscore-no-disponible">
                La API no devolvió μ ni σ_eq para este análisis: no hay z-score que mostrar.
              </p>
            </Seccion>
          )}
          <Pronostico
            ou={ou}
            pronosticos={analisis.forecasts ?? []}
            bandas={bandas}
            spread={analisis.spread}
            split={analisis.split}
            sintetico={sintetico}
          />
          <Residuos residuos={analisis.residuals} sintetico={sintetico} />
          <EstabilidadOU estabilidad={analisis.ou_stability} ou={ou} sintetico={sintetico} />
          {bandas && (
            <BandasIntervalos
              bandas={bandas}
              pronosticos={analisis.forecasts ?? []}
              ou={ou}
              sintetico={sintetico}
            />
          )}
        </>
      )}
      {avisosGenerales.length > 0 && (
        <Seccion
          id="ou-avisos"
          titulo="Avisos del análisis"
          descripcion="Todos los avisos generales que devolvió la API para este análisis (algunos ya se comentan en sus secciones)."
        >
          <ListaAvisos avisos={avisosGenerales} />
        </Seccion>
      )}
    </>
  );
}
