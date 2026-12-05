/**
 * Sección 4.1: ADF y KPSS de cada serie, en niveles y en primeras diferencias, con la
 * interpretación combinada (decisión E2) que devuelve la API.
 */
import type { IntegrationResult, PairAnalysisOut, SpreadType } from '@/api';
import { EtiquetaSintetico, Formula, Seccion, TablaDatos, Tarjeta } from '@/components';
import { cx } from '@/lib/cx';
import { formatEntero, formatNumber, formatPValue } from '@/lib/format';
import { useLab } from '@/store';

import { AYUDAS } from './textos';
import {
  ETIQUETAS_INTEGRACION,
  etiquetaNivel,
  filasIntegracion,
  formatEstadistico,
  integracionesOrdenadas,
  NIVELES_CRITICOS,
  valorCritico,
  type FilaPrueba,
} from './utilidades';

function Clasificacion({ r }: { r: IntegrationResult }) {
  const etiquetas = useLab((s) => s.glosario?.integration_labels);
  const texto = etiquetas?.[r.classification] ?? ETIQUETAS_INTEGRACION[r.classification];
  const compatible = r.classification === 'compatible_I1';
  return (
    <span
      data-testid="clasificacion-integracion"
      data-clasificacion={r.classification}
      className={cx(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm font-semibold',
        compatible
          ? 'border-info-borde bg-info-fondo text-info'
          : 'border-advertencia-borde bg-advertencia-fondo text-advertencia',
      )}
    >
      <span aria-hidden="true">{compatible ? '✓' : '⚠️'}</span>
      {texto}
    </span>
  );
}

function TablaSerie({
  r,
  spreadType,
  sintetico,
}: {
  r: IntegrationResult;
  spreadType: SpreadType;
  sintetico: boolean;
}) {
  const niveles = spreadType === 'precio' ? 'Niveles (precios)' : 'Niveles (log-precios)';
  return (
    <Tarjeta
      titulo={r.symbol}
      acciones={
        <>
          {sintetico && <EtiquetaSintetico tamano="sm" />}
          <Clasificacion r={r} />
        </>
      }
    >
      <TablaDatos<FilaPrueba>
        titulo={`Pruebas de raíz unitaria y estacionariedad de ${r.symbol}`}
        ocultarTitulo
        densa
        filas={filasIntegracion(r)}
        claveFila={(f) => f.clave}
        columnas={[
          {
            clave: 'prueba',
            titulo: 'Prueba y serie',
            valor: (f) => (
              <>
                <span className="font-semibold">{f.prueba}</span>
                <span className="block text-xs whitespace-nowrap text-tinta-suave">
                  {f.serie === 'niveles' ? niveles : 'Primeras diferencias'}
                </span>
              </>
            ),
          },
          { clave: 'nula', titulo: 'Hipótesis nula', ayuda: AYUDAS.nula, valor: (f) => f.nula },
          {
            clave: 'estadistico',
            titulo: 'Estadístico',
            numerica: true,
            ayuda: AYUDAS.estadistico,
            valor: (f) => formatEstadistico(f.resultado.statistic),
          },
          {
            clave: 'p',
            titulo: 'p-value',
            numerica: true,
            ayuda: `${AYUDAS.pvalor} ${AYUDAS.pvalorKpss}`,
            valor: (f) => formatPValue(f.resultado.pvalue, f.resultado.pvalue_bound ?? 'exacto'),
          },
          {
            clave: 'vc',
            titulo: `VC ${NIVELES_CRITICOS.map(etiquetaNivel).join(' · ')}`,
            numerica: true,
            ayuda: `${AYUDAS.criticos} ${AYUDAS.criticosKpss}`,
            className: 'whitespace-nowrap',
            valor: (f) =>
              NIVELES_CRITICOS.map((nivel) =>
                formatNumber(valorCritico(f.resultado.critical_values, nivel), 3),
              ).join(' · '),
          },
          {
            clave: 'rezagos',
            titulo: 'Rezagos / obs.',
            numerica: true,
            ayuda: `${AYUDAS.rezagos} ${AYUDAS.observaciones}`,
            className: 'whitespace-nowrap',
            valor: (f) => `${formatEntero(f.resultado.lags)} / ${formatEntero(f.resultado.nobs)}`,
          },
          {
            clave: 'lectura',
            titulo: 'Resultado',
            ayuda: AYUDAS.rechaza,
            valor: (f) => f.lectura,
          },
        ]}
      />
      <p className="mt-3 text-sm" data-testid="explicacion-integracion">
        {r.explanation}
      </p>
    </Tarjeta>
  );
}

export function Integracion({
  analisis,
  spreadType,
  sintetico,
}: {
  analisis: PairAnalysisOut;
  spreadType: SpreadType;
  sintetico: boolean;
}) {
  const series = integracionesOrdenadas(analisis);
  const alfa = series[0]?.alpha;
  return (
    <Seccion
      id="coint-integracion"
      titulo="1. ¿Cada serie se comporta como un precio? (ADF y KPSS)"
      ayuda={AYUDAS.clasificacion}
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> Un precio suele «deambular» sin volver a un nivel fijo
            (integrado de orden 1, I(1)), pero sus cambios diarios sí son estables (I(0)). La
            cointegración busca dos series I(1) cuya combinación sea estable; si una serie ya fuera
            estable por sí sola, la prueba de Engle–Granger daría un resultado engañoso.
          </p>
          <p className="mt-1">
            <strong>Fórmulas.</strong> ADF parte de que hay raíz unitaria (no estacionaria) y KPSS
            de lo contrario (estacionaria): sus hipótesis nulas son opuestas, así que solo cuando
            coinciden la conclusión es sólida.
          </p>
          <Formula
            bloque
            tex={String.raw`\text{ADF: } \Delta x_t = c + \gamma\,x_{t-1} + \sum_{j=1}^{p}\phi_j\,\Delta x_{t-j} + e_t,\qquad H_0:\ \gamma = 0`}
            etiqueta="ADF: la diferencia de x es c más gamma por x del día anterior más rezagos; hipótesis nula gamma igual a cero, raíz unitaria."
          />
          <Formula
            bloque
            tex={String.raw`\text{KPSS: } x_t = c + r_t + u_t,\quad r_t = r_{t-1} + v_t,\qquad H_0:\ \sigma_v^2 = 0`}
            etiqueta="KPSS: x es c más un paseo aleatorio r más ruido; hipótesis nula, la varianza del paseo es cero, serie estacionaria."
          />
          <p className="mt-1">
            <strong>Regla combinada (decisión E2).</strong> «Compatible con I(1)» si en niveles ADF
            no rechaza y KPSS rechaza, y en diferencias ADF rechaza y KPSS no rechaza. «Posiblemente
            estacionaria» si en niveles ADF rechaza y KPSS no. En otro caso, «resultado ambiguo». Si
            alguna serie no es compatible con I(1), el par queda en «⚠️ Supuestos dudosos».
            {alfa !== undefined && (
              <> Nivel de las pruebas: {formatNumber(alfa, { decimales: 4, minDecimales: 0 })}.</>
            )}
          </p>
        </>
      }
    >
      {series.length === 0 ? (
        <p className="text-sm text-tinta-suave" data-testid="integracion-no-disponible">
          No hay pruebas de integración: el análisis se detuvo antes (revisa el estado del par y sus
          causas).
        </p>
      ) : (
        <div className="grid gap-4 *:min-w-0">
          {series.map((r) => (
            <TablaSerie key={r.symbol} r={r} spreadType={spreadType} sintetico={sintetico} />
          ))}
        </div>
      )}
    </Seccion>
  );
}
