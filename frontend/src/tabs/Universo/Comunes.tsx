/**
 * Piezas pequeñas comunes a los paneles de la pestaña «1. Universo y datos».
 */
import type { ReactNode } from 'react';

import { aApiError } from '@/api';
import { Aviso, Boton, CampoFecha } from '@/components';

import { errorRango, esErrorDeRed } from './utilidades';

export interface Rango {
  inicio: string;
  fin: string;
}

/** Vistas del selector «¿De dónde salen los datos?». */
export type VistaDatos = 'ejemplos' | 'proveedor' | 'csv' | 'sintetico' | 'cache';

/** Rango de fechas a descargar (AAAA-MM-DD), con su error. */
export function RangoFechas({
  rango,
  onCambio,
  deshabilitado = false,
}: {
  rango: Rango;
  onCambio: (rango: Rango) => void;
  deshabilitado?: boolean;
}) {
  const error = errorRango(rango.inicio, rango.fin);
  return (
    <div className="space-y-1">
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoFecha
          etiqueta="Desde"
          valor={rango.inicio}
          onCambio={(inicio) => onCambio({ ...rango, inicio })}
          deshabilitado={deshabilitado}
          ayuda="Primera fecha a descargar (inclusive). Las fechas van en formato AAAA-MM-DD."
        />
        <CampoFecha
          etiqueta="Hasta"
          valor={rango.fin}
          onCambio={(fin) => onCambio({ ...rango, fin })}
          deshabilitado={deshabilitado}
          ayuda="Última fecha a descargar (inclusive). Un fin posterior a hoy se recorta a hoy."
        />
      </div>
      {error && (
        <p className="text-xs text-bloqueo" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Si el error es de red del proveedor (sin internet o límite de peticiones), sugiere
 * alternativas que funcionan sin conexión: la caché local, un CSV o datos SINTÉTICOS.
 */
export function SugerenciaSinRed({
  error,
  onIr,
}: {
  error: unknown;
  onIr: (vista: VistaDatos) => void;
}) {
  if (!esErrorDeRed(error)) return null;
  const limite = aApiError(error).code === 'LIMITE_PETICIONES';
  return (
    <Aviso tono="info" titulo="Puedes seguir trabajando sin conexión" className="mt-2">
      <p>
        {limite
          ? 'El proveedor está limitando las peticiones: espera unos minutos antes de reintentar.'
          : 'El proveedor en línea no responde (¿sin internet?).'}{' '}
        Mientras tanto puedes usar series que ya están en la caché local, subir un CSV o generar un
        par SINTÉTICO.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Boton tamano="sm" onClick={() => onIr('cache')}>
          Ver la caché local
        </Boton>
        <Boton tamano="sm" onClick={() => onIr('csv')}>
          Subir un CSV
        </Boton>
        <Boton tamano="sm" onClick={() => onIr('sintetico')}>
          Generar un par SINTÉTICO
        </Boton>
      </div>
    </Aviso>
  );
}

/** Línea de ayuda bajo un formulario. */
export function NotaFormulario({ children }: { children: ReactNode }) {
  return <p className="text-xs text-tinta-suave">{children}</p>;
}
