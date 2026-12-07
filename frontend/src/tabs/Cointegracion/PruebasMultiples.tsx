/**
 * Sección 4.3: p-value original y ajustado por pruebas múltiples (Benjamini–Hochberg o
 * Benjamini–Yekutieli), lado a lado y con explicación (decisiones E4 y A8).
 */
import type { PairAnalysisOut } from '@/api';
import {
  Aviso,
  Boton,
  Dato,
  EtiquetaSintetico,
  Formula,
  ListaDatos,
  Seccion,
  TablaDatos,
} from '@/components';
import { formatEntero, formatNumber, formatPValue } from '@/lib/format';
import { selectFamiliaRanking, useLab } from '@/store';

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
  // Procedencia del ranking (H9, H28): la familia del universo y el registro de selección.
  const familia = useLab(selectFamiliaRanking);
  const registro = useLab((s) => s.registroSeleccion);
  const avisoAnalisis = useLab((s) => s.avisoAnalisis);
  const setAnalisis = useLab((s) => s.setAnalisis);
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
      {familia && (
        <Aviso tono="info" titulo="Familia del ranking">
          <p data-testid="familia-ranking">
            Familia del ranking: m = {formatEntero(familia.pvalues.length)} (ranking{' '}
            {familia.ranking_hash.slice(0, 8)}…). El estado de este par usa la misma corrección que
            en el ranking del universo. Al cambiar la configuración del análisis, el par vuelve a m
            = 2.
          </p>
          {registro && (
            <p className="mt-1" data-testid="registro-seleccion">
              Este par se eligió en un ranking de {formatEntero(registro.n_pairs)} pares (puesto{' '}
              {formatEntero(registro.rank)}): su validación ya se usó para elegirlo, así que es
              optimista. Solo la prueba de un estudio es una medida honesta.
            </p>
          )}
          <div className="mt-2">
            <Boton
              tamano="sm"
              onClick={() => setAnalisis({ fdr_family: undefined })}
              data-testid="volver-m2"
            >
              Volver a m = 2 (familia propia)
            </Boton>
          </div>
        </Aviso>
      )}
      {!familia && avisoAnalisis && (
        <Aviso tono="advertencia">
          <p data-testid="aviso-analisis">{avisoAnalisis}</p>
        </Aviso>
      )}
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
            Solo cuenta la fila elegida: la evidencia se decide con su p ajustado. En el ranking del
            universo (sección «Ranking del universo») la familia son todos los pares × 2 direcciones
            (m = 2N, con N pares), y la corrección suele ser mucho más exigente.
          </p>
        </>
      )}
    </Seccion>
  );
}
