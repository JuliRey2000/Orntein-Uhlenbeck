/**
 * Pestaña «3. Cointegración y ranking» (sección 4 y 12 de la especificación).
 *
 * Analiza el par con /api/pairs/analyze (configuración del store) y muestra, solo con la
 * formación: ADF y KPSS de cada serie con su interpretación combinada, Engle–Granger en
 * las dos direcciones (dirección elegida e indicada), el p-value original y el ajustado
 * por pruebas múltiples lado a lado, la estabilidad por ventanas y el estado del par con
 * todas sus causas. Los parámetros del análisis se pueden cambiar con su explicación. El
 * ranking de un universo (de 2 a 30 series) se calcula en segundo plano en su sección y
 * cada fila se puede abrir aquí con la familia del universo («Analizar este par»).
 */
import { IndiceSecciones } from '@/components';
import { selectAnalisisPar, selectEsSintetico, selectParCompleto, useLab } from '@/store';

import { AnalizarPar } from './AnalizarPar';
import { EngleGranger } from './EngleGranger';
import { Estabilidad } from './Estabilidad';
import { Integracion } from './Integracion';
import { ParametrosAnalisis } from './ParametrosAnalisis';
import { PruebasMultiples } from './PruebasMultiples';
import { Ranking } from './Ranking';

const ENTRADAS_CON_ANALISIS = [
  { id: 'coint-integracion', texto: '1. ADF y KPSS' },
  { id: 'coint-engle-granger', texto: '2. Engle–Granger' },
  { id: 'coint-pruebas-multiples', texto: '3. p original y ajustado' },
  { id: 'coint-estabilidad', texto: '4. Estabilidad' },
  { id: 'coint-parametros', texto: 'Parámetros' },
  { id: 'coint-ranking', texto: 'Ranking del universo' },
] as const;

export default function Cointegracion() {
  const analisis = useLab(selectAnalisisPar);
  const spreadType = useLab((s) => s.analisis?.config.analysis?.spread_type ?? 'log');
  const sintetico = useLab(selectEsSintetico);
  const parCompleto = useLab(selectParCompleto);

  return (
    <>
      {analisis && <IndiceSecciones entradas={ENTRADAS_CON_ANALISIS} />}
      <AnalizarPar />
      {analisis && (
        <>
          <Integracion analisis={analisis} spreadType={spreadType} sintetico={sintetico} />
          <EngleGranger analisis={analisis} sintetico={sintetico} />
          <PruebasMultiples analisis={analisis} sintetico={sintetico} />
          <Estabilidad analisis={analisis} sintetico={sintetico} />
        </>
      )}
      {parCompleto && <ParametrosAnalisis />}
      <Ranking />
    </>
  );
}
