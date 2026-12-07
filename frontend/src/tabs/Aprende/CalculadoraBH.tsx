import { useId, useMemo, useState } from 'react';

import { Boton, CampoNumero, InfoTooltip, Tarjeta } from '@/components';
import { formatEntero, formatNumber } from '@/lib/format';

import {
  benjaminiHochberg,
  comparacionCorrecciones,
  leerPValues,
  P_EJEMPLO_BH,
  type FilaBH,
} from './ejemplos';
import { TablaBH } from './TablaBH';

const TEXTO_INICIAL = P_EJEMPLO_BH.map((p) =>
  formatNumber(p, { decimales: 4, minDecimales: 0 }),
).join('; ');

/** Calculadora de Benjamini–Hochberg: el usuario escribe sus p-values y ve los ajustados. */
export function CalculadoraBH() {
  const id = useId();
  const [texto, setTexto] = useState(TEXTO_INICIAL);
  const [q, setQ] = useState(0.05);
  const { valores, invalidos } = useMemo(() => leerPValues(texto), [texto]);
  const filas: FilaBH[] = useMemo(() => benjaminiHochberg(valores, q), [valores, q]);
  const resumen = comparacionCorrecciones(valores, q);

  return (
    <Tarjeta
      titulo="Prueba con tus p-values"
      ayuda="Escribe p-values entre 0 y 1 separados por punto y coma, espacios o saltos de línea (coma o punto decimal)."
    >
      <div className="space-y-3 text-sm" data-testid="calculadora-bh">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <div className="space-y-1">
            <label htmlFor={id} className="flex items-center gap-1 font-medium">
              p-values (uno por dirección probada)
              <InfoTooltip
                texto="Con un solo par, la familia son sus dos direcciones (m = 2). En un universo, todos los pares × 2 direcciones."
                etiqueta="Ayuda: p-values"
              />
            </label>
            <textarea
              id={id}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={3}
              spellCheck={false}
              className="w-full rounded-md border border-borde bg-superficie px-2 py-1.5 font-mono text-sm"
            />
          </div>
          <CampoNumero
            etiqueta="Nivel q (= α)"
            valor={q}
            onCambio={(v) => v !== null && setQ(v)}
            min={0.001}
            max={0.5}
            decimales={3}
            ayuda="Proporción esperada de falsos descubrimientos que se tolera. En la pestaña 3 se llama «Nivel α»: un par tiene evidencia si su p ajustado ≤ α, que es lo mismo que la corrección con q = α. No cambia los p ajustados, solo qué se rechaza."
            className="sm:w-36"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton tamano="sm" variante="sutil" onClick={() => setTexto(TEXTO_INICIAL)}>
            Volver al ejemplo de 10 p-values
          </Boton>
          <Boton tamano="sm" variante="sutil" onClick={() => setTexto('0,030; 0,400')}>
            Un solo par: 0,030 y 0,400
          </Boton>
        </div>
        {invalidos.length > 0 && (
          <p role="alert" className="text-bloqueo">
            {invalidos.length === 1
              ? 'Se ignora 1 valor que no es un p-value entre 0 y 1: '
              : `Se ignoran ${formatEntero(invalidos.length)} valores que no son p-values entre 0 y 1: `}
            {invalidos.slice(0, 5).join(', ')}
            {invalidos.length > 5 ? '…' : ''}.
          </p>
        )}
        {valores.length === 0 ? (
          <p className="text-tinta-suave">Escribe al menos un p-value para ver el ajuste.</p>
        ) : (
          <>
            <p role="status">
              m = {formatEntero(valores.length)}: sin corrección se rechazan{' '}
              <strong>{formatEntero(resumen.sinCorreccion)}</strong>; con Benjamini–Hochberg,{' '}
              <strong>{formatEntero(resumen.bh)}</strong>; con Bonferroni (p ≤{' '}
              {formatNumber(resumen.umbralBonferroni, { decimales: 5, minDecimales: 0 })}),{' '}
              <strong>{formatEntero(resumen.bonferroni)}</strong>.
            </p>
            <TablaBH filas={filas} titulo="Tus p-values ordenados y ajustados" mostrarOriginal />
          </>
        )}
      </div>
    </Tarjeta>
  );
}
