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
  exigirCuerpoSinPrueba,
  exigirSinPrueba,
  MENSAJE_RANKING_CONFIG_ILEGIBLE,
  type ApiLab,
  type CamposCsv,
  type OpcionesExportarRanking,
  type OpcionesLlamada,
  type ValoresRejilla,
} from './endpoints';
export {
  ApiError,
  CODIGOS_CLIENTE,
  MENSAJE_SIN_CONEXION,
  MENSAJE_TIEMPO_AGOTADO,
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
  ETIQUETAS_TIPO_TRABAJO,
  TIPOS_TRABAJO,
  esperarTrabajo,
  resultadoAvance,
  resultadoComparacion,
  resultadoDeTipo,
  resultadoRanking,
  type EstadoTrabajo,
  type OpcionesSondeo,
  type ResultadoPorTipo,
  type ResultadoTrabajo,
  type TipoTrabajo,
} from './trabajos';
export { useTrabajo, type EstadoTrabajoUI, type FaseTrabajo } from './useTrabajo';
export * from './tipos';
