/**
 * Ganchos compartidos (G82; nacieron en la pestaña «8. Exportación»): acciones asíncronas
 * locales con carga, error y cancelación (p. ej. descargar un ZIP o pedir la rejilla de
 * umbrales), e informes HTML abiertos desde un enlace `blob:` (que se libera al cambiar).
 * Sus resultados no pertenecen al par: no van al store (G50).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { aApiError, type Descarga } from '@/api';

export interface Accion<A extends unknown[], R> {
  /** Ejecuta la acción (cancela la anterior si seguía en curso). null si falló o se canceló. */
  ejecutar: (...args: A) => Promise<R | null>;
  cargando: boolean;
  /** Error de la última ejecución (null si fue bien o se canceló). */
  error: unknown;
  /** Borra el error mostrado. */
  limpiarError: () => void;
}

/**
 * Acción asíncrona local con estado de carga y error. La función recibe la señal de
 * cancelación; la petición en curso se cancela al desmontar o al lanzar otra.
 */
export function useAccion<A extends unknown[], R>(
  fn: (signal: AbortSignal, ...args: A) => Promise<R>,
): Accion<A, R> {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const actual = useRef<AbortController | null>(null);
  const funcion = useRef(fn);

  useEffect(() => {
    funcion.current = fn;
  }, [fn]);

  const ejecutar = useCallback(async (...args: A): Promise<R | null> => {
    actual.current?.abort();
    const control = new AbortController();
    actual.current = control;
    setCargando(true);
    setError(null);
    try {
      const r = await funcion.current(control.signal, ...args);
      return actual.current === control ? r : null;
    } catch (e) {
      if (actual.current === control && !aApiError(e).esCancelacion) setError(e);
      return null;
    } finally {
      if (actual.current === control) {
        actual.current = null;
        setCargando(false);
      }
    }
  }, []);

  const limpiarError = useCallback(() => setError(null), []);

  useEffect(() => () => actual.current?.abort(), []);

  return { ejecutar, cargando, error, limpiarError };
}

/** Informe HTML listo para abrir (enlace `blob:` local, sin volver a pedirlo a la API). */
export interface InformeListo {
  url: string;
  nombre: string;
  tamano: number;
  /** A qué corresponde (hash de la configuración o id del estudio). */
  clave: string;
}

/**
 * Guarda el último informe HTML generado como enlace `blob:` (tipo text/html, para que el
 * navegador lo muestre) y libera el anterior al sustituirlo y al desmontar.
 */
export function useInforme() {
  const [informe, setInforme] = useState<InformeListo | null>(null);
  const url = useRef<string | null>(null);

  const liberar = useCallback(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);

  const poner = useCallback(
    (d: Descarga, clave: string) => {
      liberar();
      const nueva = URL.createObjectURL(new Blob([d.blob], { type: 'text/html;charset=utf-8' }));
      url.current = nueva;
      setInforme({ url: nueva, nombre: d.nombre, tamano: d.blob.size, clave });
    },
    [liberar],
  );

  const quitar = useCallback(() => {
    liberar();
    setInforme(null);
  }, [liberar]);

  useEffect(() => liberar, [liberar]);

  return { informe, poner, quitar };
}
