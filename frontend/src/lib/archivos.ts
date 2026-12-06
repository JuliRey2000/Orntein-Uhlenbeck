/**
 * Nombres de los archivos exportados y marca SINTÉTICA (decisiones D5, D10 y A4), compartidos
 * por la exportación, el ranking, el avance por ventanas y la rejilla (G82).
 *
 * Regla: TODO archivo con datos sintéticos lleva el prefijo «SINTETICO_» (los datos
 * sintéticos nunca se presentan como históricos, §17). Ejemplo: «run_config.json» de un par
 * SINT-A/SINT-B → «SINTETICO_run_config.json».
 */
import type { RunConfig } from '@/api';

/** Prefijo de TODOS los archivos exportados con datos sintéticos (decisiones D5 y A4). */
export const PREFIJO_SINTETICO = 'SINTETICO_';

/** Nombre con el prefijo SINTETICO_ si los datos son sintéticos. */
export function nombreArchivo(base: string, sintetico: boolean): string {
  return sintetico ? `${PREFIJO_SINTETICO}${base}` : base;
}

/** True si la configuración fijada usa datos SINTÉTICOS (origen o proveedor de alguna serie). */
export function configSintetica(config: Pick<RunConfig, 'data_origin' | 'pair'>): boolean {
  const { pair } = config;
  return (
    config.data_origin === 'SINTETICO' ||
    [pair.a, pair.b, pair.exec_a, pair.exec_b].some((r) => r?.provider === 'synthetic')
  );
}
