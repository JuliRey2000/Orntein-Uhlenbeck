/**
 * Componentes compartidos del laboratorio. Importa desde aquí:
 *
 *   import { Seccion, Tarjeta, Grafico, TablaDatos, Formula, MensajeError } from '@/components';
 *
 * Documentación de props y ejemplos: frontend/CONVENCIONES.md.
 */
export { Aviso, BannerIlustrativo, ListaAvisos, type TonoAviso } from './Aviso';
export { AvisoEducativo } from './AvisoEducativo';
export { BarraProgreso, Cargando } from './Cargando';
export {
  Boton,
  CampoFecha,
  CampoNumero,
  CampoTexto,
  Casilla,
  Selector,
  type OpcionSelector,
  type VarianteBoton,
} from './Controles';
export { DialogoConfirmacion } from './DialogoConfirmacion';
export { EstadoPar } from './EstadoPar';
export { ErrorReservado } from './ErrorReservado';
export { EstadoVacio } from './EstadoVacio';
export { BandaSintetico, EtiquetaSintetico } from './EtiquetaSintetico';
export { FichaSerie } from './FichaSerie';
export { Formula } from './Formula';
export { Grafico, type PropsGrafico } from './Grafico';
export { IndiceSecciones, type EntradaIndice } from './IndiceSecciones';
export { InfoTooltip } from './InfoTooltip';
export { LimiteError } from './LimiteError';
export { MensajeError } from './MensajeError';
export { PanelDescarte, type DatosDescarte } from './PanelDescarte';
export { ParEnLineas } from './ParEnLineas';
export { Dato, ListaDatos, Seccion, Tarjeta } from './Seccion';
export { SelectorArchivo, type PropsSelectorArchivo } from './SelectorArchivo';
export { TablaDatos, type ColumnaTabla } from './TablaDatos';
