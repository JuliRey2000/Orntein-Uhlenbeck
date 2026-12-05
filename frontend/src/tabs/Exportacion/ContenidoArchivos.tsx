import { EtiquetaSintetico, Formula, TablaDatos, Tarjeta } from '@/components';

import { ARCHIVOS_EXPORTACION, nombreArchivo, type DescripcionArchivo } from './archivos';

/**
 * Qué hay en cada archivo exportado, formatos de los CSV y cómo distinguir datos
 * históricos de sintéticos (prefijo SINTETICO_ y columna tipo_datos).
 */
export function ContenidoArchivos({ sintetico }: { sintetico: boolean }) {
  return (
    <div className="space-y-4" data-testid="contenido-archivos">
      <TablaDatos<DescripcionArchivo>
        titulo={
          <span className="inline-flex items-center gap-2">
            Archivos del ZIP {sintetico ? '(par actual SINTÉTICO)' : ''}
            {sintetico && <EtiquetaSintetico />}
          </span>
        }
        filas={ARCHIVOS_EXPORTACION}
        claveFila={(f) => f.base}
        columnas={[
          {
            clave: 'nombre',
            titulo: 'Archivo',
            valor: (f) => (
              <span className="font-mono text-xs break-all">
                {nombreArchivo(f.base, sintetico)}
              </span>
            ),
            className: 'min-w-[11rem]',
          },
          {
            clave: 'contenido',
            titulo: 'Qué contiene',
            valor: (f) => f.contenido,
            className: 'min-w-[16rem]',
          },
          {
            clave: 'detalle',
            titulo: 'Para leerlo bien',
            valor: (f) => f.detalle,
            className: 'min-w-[16rem]',
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="¿Datos históricos o sintéticos?">
          <div className="space-y-2 text-sm">
            <p>
              Con datos <strong>SINTÉTICOS</strong> (generados con una semilla, no de mercado),{' '}
              <strong>todos</strong> los archivos llevan el prefijo{' '}
              <code className="font-mono">SINTETICO_</code>, también el ZIP, el{' '}
              <code className="font-mono">run_config.json</code> y el{' '}
              <code className="font-mono">LEEME.txt</code>: por ejemplo{' '}
              <code className="font-mono break-all">SINTETICO_operaciones.csv</code>. El informe
              muestra la marca SINTÉTICO destacada en el título, en una banda y en cada gráfico.
            </p>
            <p>
              Además, la primera columna de cada CSV, <code className="font-mono">tipo_datos</code>,
              vale <code className="font-mono">HISTORICO</code> o{' '}
              <code className="font-mono">SINTETICO</code> en todas las filas: aunque alguien
              renombre el archivo, cada fila sigue diciendo de dónde viene.
            </p>
          </div>
        </Tarjeta>
        <Tarjeta titulo="Formato y reproducibilidad">
          <div className="space-y-2 text-sm">
            <ul className="list-disc space-y-1 pl-5">
              <li>
                CSV estándar: separador «,», punto decimal, UTF-8 sin BOM. Con «CSV para Excel en
                español»: separador «;», coma decimal y BOM (para que Excel lea las tildes).
              </li>
              <li>
                Encabezados en español, fechas ISO (AAAA-MM-DD), celdas vacías para datos que no
                existen (nunca se rellenan), fracciones como fracción (0,25 = 25 %).
              </li>
              <li>
                Sin fecha de generación dentro de los archivos: misma configuración y misma caché
                producen <strong>exactamente los mismos bytes</strong>. Por eso un ZIP se puede
                verificar volviendo a exportarlo o reproduciéndolo.
              </li>
              <li>
                El PnL diario de <code className="font-mono">diario.csv</code> se calcula con las
                cantidades del día anterior y los precios ejecutables, menos costes:{' '}
                <Formula
                  tex="\Delta\Pi_t = q_{y,t-1}\,\Delta P_{y,t} + q_{x,t-1}\,\Delta P_{x,t} - C_t"
                  etiqueta="PnL del día t: cantidad de y por variación de su precio, más cantidad de x por variación de su precio, menos costes"
                />
                , nunca como la diferencia del spread logarítmico.
              </li>
            </ul>
          </div>
        </Tarjeta>
      </div>
    </div>
  );
}
