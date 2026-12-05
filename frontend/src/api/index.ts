/**
 * Punto de entrada de la capa de API. Importa desde aquí en las pestañas:
 *
 *   import { api, ApiError, esOUValido, type PairAnalysisOut } from '@/api';
 */
export type * from './schema';
export { API_BASE } from './cliente';
export {
  api,
  crearApi,
  exigirSinPrueba,
  type ApiLab,
  type CamposCsv,
  type OpcionesLlamada,
} from './endpoints';
export {
  ApiError,
  CODIGOS_CLIENTE,
  MENSAJE_SIN_CONEXION,
  aApiError,
  apiErrorDesdeCuerpo,
  esCancelacion,
  extraerErrorApi,
  type CampoInvalido,
} from './errores';
export {
  guardarDescarga,
  guardarTexto,
  limpiarNombre,
  nombreDesdeContentDisposition,
  type Descarga,
} from './descargas';
export {
  ETIQUETAS_ESTADO_TRABAJO,
  esperarTrabajo,
  resultadoComparacion,
  type EstadoTrabajo,
  type OpcionesSondeo,
} from './trabajos';
export { useTrabajo, type EstadoTrabajoUI, type FaseTrabajo } from './useTrabajo';
export * from './tipos';
