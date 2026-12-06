/**
 * Editor de los pesos del puntaje (diseño F.2 y F.3, G35): borrador local, «Aplicar los pesos»
 * y «Restaurar por defecto». Sin normalización silenciosa: si la suma no es 1 (± 1e-9), el
 * error lo dice («Los pesos suman 0,95; deben sumar 1…») y no se aplican. Aplicar otros pesos
 * solo reordena la tabla (no recalcula nada) y la marca «pesos aplicados distintos de los del
 * cálculo».
 */
import { useState } from 'react';

import { Boton, CampoNumero, InfoTooltip } from '@/components';
import { formatNumber } from '@/lib/format';

import {
  CLAVES_COMPONENTES,
  PESOS_POR_DEFECTO,
  pesosIguales,
  sumaPesos,
  validarPesos,
  type Pesos,
} from './puntaje';
import { AYUDAS_RANKING, COMPONENTES_PUNTAJE } from './textos';

export function EditorPesos({
  aplicados,
  delCalculo,
  onAplicar,
}: {
  /** Pesos con los que se ordena la tabla ahora. */
  aplicados: Pesos;
  /** Pesos con los que se calculó el ranking. */
  delCalculo: Pesos;
  onAplicar: (pesos: Pesos) => void;
}) {
  const [borrador, setBorrador] = useState<Pesos>(aplicados);
  const [error, setError] = useState<string | null>(null);
  const suma = sumaPesos(borrador);
  const distintos = !pesosIguales(aplicados, delCalculo);
  const sinAplicar = !pesosIguales(borrador, aplicados);

  const cambiar = (clave: keyof Pesos, valor: number | null) => {
    setBorrador((b) => ({ ...b, [clave]: valor ?? Number.NaN }));
    setError(null);
  };

  const aplicar = () => {
    const e = validarPesos(borrador);
    setError(e);
    if (!e) onAplicar({ ...borrador });
  };

  const poner = (pesos: Pesos) => {
    setBorrador({ ...pesos });
    setError(null);
    onAplicar({ ...pesos });
  };

  return (
    <div
      className="space-y-3 rounded-lg border border-borde bg-superficie p-3"
      data-testid="editor-pesos"
    >
      <h5 className="flex items-center gap-1 text-sm font-bold">
        Pesos del puntaje
        <InfoTooltip texto={AYUDAS_RANKING.pesos} etiqueta="Ayuda: pesos del puntaje" />
      </h5>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 *:min-w-0">
        {CLAVES_COMPONENTES.map((clave) => {
          const c = COMPONENTES_PUNTAJE.find((x) => x.clave === clave)!;
          return (
            <CampoNumero
              key={clave}
              etiqueta={`${c.simbolo} · ${c.componente}`}
              valor={Number.isFinite(borrador[clave]) ? borrador[clave] : null}
              onCambio={(v) => cambiar(clave, v)}
              min={0}
              max={1}
              decimales={4}
              ayuda={`s = ${c.puntaje}. Peso por defecto: ${formatNumber(c.peso, 2)}.`}
            />
          );
        })}
      </div>
      <p className="text-sm" data-testid="suma-pesos">
        Suma de los pesos:{' '}
        <strong>
          {Number.isFinite(suma) ? formatNumber(suma, { decimales: 4, minDecimales: 2 }) : '—'}
        </strong>{' '}
        (debe ser 1; no se normaliza sola)
      </p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-bloqueo" data-testid="error-pesos">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Boton variante="primario" onClick={aplicar} data-testid="aplicar-pesos">
          Aplicar los pesos
        </Boton>
        <Boton onClick={() => poner(PESOS_POR_DEFECTO)} data-testid="restaurar-pesos">
          Restaurar por defecto
        </Boton>
        {distintos && (
          <Boton variante="sutil" onClick={() => poner(delCalculo)}>
            Volver a los pesos del cálculo
          </Boton>
        )}
      </div>
      {sinAplicar && !error && (
        <p className="text-xs text-tinta-suave">
          Hay cambios sin aplicar: la tabla sigue ordenada con los pesos aplicados.
        </p>
      )}
      {distintos && (
        <p
          className="rounded border border-advertencia-borde bg-advertencia-fondo px-2 py-1 text-sm text-advertencia"
          data-testid="pesos-distintos"
        >
          Pesos aplicados distintos de los del cálculo: la tabla se reordenó con Σ wᵢ·sᵢ sin
          recalcular nada. Los puestos guardados en el ranking (y en «Analizar este par») son los
          del cálculo; la exportación usará los pesos aplicados y lo dirá en su LEEME.
        </p>
      )}
    </div>
  );
}
