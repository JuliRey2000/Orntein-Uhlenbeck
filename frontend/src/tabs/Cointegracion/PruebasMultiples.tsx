/**
 * Sección 4.3: p-value original y ajustado por pruebas múltiples (Benjamini–Hochberg o
 * Benjamini–Yekutieli), lado a lado y con explicación (decisiones E4 y A8).
 */
import type { PairAnalysisOut } from '@/api';
import { Dato, EtiquetaSintetico, Formula, ListaDatos, Seccion, TablaDatos } from '@/components';
import { formatEntero, formatNumber, formatPValue } from '@/lib/format';
import { useLab } from '@/store';

import { AYUDAS } from './textos';
import { filasPValores, nombreMetodoFdr, type FilaPValores } from './utilidades';

export function PruebasMultiples({
  analisis,
  sintetico,
}: {
  analisis: PairAnalysisOut;
  sintetico: boolean;
}) {
  const explicacionFdr = useLab((s) => s.glosario?.fdr_explanation);
  const decision = analisis.eg_decision;
  const filas = filasPValores(analisis);
  const alfa = decision?.alpha_level ?? 0.05;
  const metodo = decision?.fdr_method ?? 'bh';
  const m = decision?.family_size ?? 2;

  return (
    <Seccion
      id="coint-pruebas-multiples"
      titulo="3. Corrección por pruebas múltiples: p original y ajustado"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong>{' '}
            {explicacionFdr ??
              'Si haces muchas pruebas, algunas parecerán significativas por puro azar. La corrección ajusta los p-values para controlar la proporción esperada de falsos descubrimientos (FDR).'}{' '}
            Incluso con un solo par se hacen dos intentos (las dos direcciones) y se elige el mejor:
            por eso la familia corregida tiene m = 2.
          </p>
          <Formula
            bloque
            tex={String.raw`p_{(1)} \le \dots \le p_{(m)},\qquad \tilde p_{(i)} = \min_{k \ge i}\ \min\!\left(1,\ \frac{m\,p_{(k)}}{k}\right)\qquad \text{evidencia si } \tilde p_{\text{elegida}} \le \alpha`}
            etiqueta="Se ordenan los p-values; el p ajustado de la posición i es el mínimo, para k mayor o igual que i, de m por p de k entre k, sin pasar de uno. Hay evidencia si el p ajustado de la dirección elegida es menor o igual que alfa."
          />
          <p className="mt-1">
            <strong>Ejemplo (m = 2).</strong> Con p = 0,030 en una dirección y 0,400 en la otra, los
            ajustados son 2·0,030/1 = 0,060 y 2·0,400/2 = 0,400. El 0,030 «parecía significativo»,
            pero tras reconocer que se hicieron dos intentos (0,060 &gt; 0,05) ya no lo es. Los p
            ajustados no dependen de q: el umbral es el mismo nivel α de la interfaz (decisión A8).
          </p>
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      {!decision || filas.length === 0 ? (
        <p className="text-sm text-tinta-suave" data-testid="fdr-no-disponible">
          No hay p-values que corregir: el análisis se detuvo antes de Engle–Granger.
        </p>
      ) : (
        <>
          <ListaDatos>
            <Dato etiqueta="Método" ayuda={AYUDAS.metodoFdr} valor={nombreMetodoFdr(metodo)} />
            <Dato
              etiqueta="Pruebas en la familia (m)"
              ayuda={AYUDAS.familia}
              valor={formatEntero(m)}
            />
            <Dato
              etiqueta="Nivel α"
              ayuda={AYUDAS.egNivel}
              valor={formatNumber(alfa, { decimales: 4, minDecimales: 0 })}
            />
            <Dato
              etiqueta="Decisión"
              valor={
                <span data-testid="decision-fdr">
                  {decision.evidence
                    ? 'Hay evidencia en la ventana evaluada'
                    : 'Evidencia insuficiente'}
                </span>
              }
            />
          </ListaDatos>
          <TablaDatos<FilaPValores>
            titulo="p-value original y ajustado por dirección"
            densa
            filas={filas}
            claveFila={(f) => f.direccion}
            resaltarFila={(f) => f.elegida}
            columnas={[
              {
                clave: 'direccion',
                titulo: 'Dirección',
                valor: (f) => (
                  <span>
                    {f.nombre}
                    {f.elegida && (
                      <span className="ml-1 rounded bg-acento px-1 text-xs font-semibold text-white">
                        elegida
                      </span>
                    )}
                  </span>
                ),
              },
              {
                clave: 'original',
                titulo: 'p original',
                numerica: true,
                ayuda: AYUDAS.pOriginal,
                valor: (f) => formatPValue(f.pOriginal),
              },
              {
                clave: 'ajustado',
                titulo: `p ajustado (${metodo.toUpperCase()})`,
                numerica: true,
                ayuda: AYUDAS.pAjustado,
                valor: (f) => formatPValue(f.pAjustado),
              },
              {
                clave: 'regla',
                titulo: 'p ajustado ≤ α',
                valor: (f) => (f.rechaza === null ? '—' : f.rechaza ? 'Sí' : 'No'),
              },
            ]}
          />
          <p className="text-sm text-tinta-suave">
            Solo cuenta la fila elegida: la evidencia se decide con su p ajustado. En un ranking de
            muchos pares (fase 4) la familia serán todos los pares × 2 direcciones, y la corrección
            será mucho más exigente.
          </p>
        </>
      )}
    </Seccion>
  );
}
