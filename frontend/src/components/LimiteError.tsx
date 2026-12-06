import { Component, createRef, type ErrorInfo, type ReactNode } from 'react';

import { AvisoEducativo } from './AvisoEducativo';
import { Boton } from './Controles';

/**
 * Dónde está el límite: una pestaña, una zona común de la App (cabecera, panel lateral) o
 * toda la App (último recurso, en main.tsx).
 */
export type AmbitoLimite = 'pestana' | 'zona' | 'raiz';

const TEXTOS: Record<
  AmbitoLimite,
  (nombre: string, reintento?: string) => { titulo: string; texto: string }
> = {
  pestana: (nombre) => ({
    titulo: `Algo falló al mostrar «${nombre}»`,
    texto:
      'La pestaña recibió datos que no esperaba o encontró un error interno. El resto del laboratorio sigue funcionando: puedes volver a intentarlo, ir a otra pestaña o recargar la página (se perderán el par elegido y el análisis).',
  }),
  // Sin «debajo» ni «al lado»: el panel lateral va al lado de las pestañas en escritorio y
  // encima en un móvil (G114).
  zona: (nombre, reintento) => ({
    titulo: `Algo falló al mostrar ${nombre}`,
    texto: `Esta parte recibió datos que no esperaba o encontró un error interno. El aviso educativo y las pestañas siguen funcionando. ${
      reintento
        ? `«Volver a intentarlo» ${reintento}; «Recargar la página» empieza de cero (se perderán el par elegido y el análisis).`
        : 'Volver a dibujarla con los mismos datos fallaría igual: puedes recargar la página (se perderán el par elegido y el análisis).'
    }`,
  }),
  raiz: () => ({
    titulo: 'Algo falló al mostrar el laboratorio',
    texto:
      'La interfaz recibió datos que no esperaba o encontró un error interno y no puede mostrarse. «Volver a intentarlo» vacía el par, la configuración y los resultados de esta página y vuelve a empezar; los estudios guardados y los datos descargados siguen en la API. «Recargar la página» hace lo mismo desde cero.',
  }),
};

/**
 * Qué clase de fallo fue, en español (el mensaje del motor de JavaScript está en inglés y
 * queda plegado como detalle técnico; G120). Un `ApiError` ya trae su mensaje en español.
 */
function describirError(error: Error): string {
  switch (error.name) {
    case 'ApiError':
      return error.message;
    case 'TypeError':
      return 'un dato no tenía la forma que la interfaz esperaba (por ejemplo, faltaba un campo).';
    case 'RangeError':
      return 'un valor quedó fuera del rango que la interfaz admite.';
    case 'ReferenceError':
      return 'la interfaz usó algo que no existe (un error de programación).';
    default:
      return 'un error interno de la interfaz.';
  }
}

/** Elemento que recibe el foco tras «Volver a intentarlo» si se perdió (el área de trabajo). */
const ID_FOCO_POR_DEFECTO = 'contenido';

/**
 * Límite de errores (Error Boundary) de una pestaña o de una zona de la App (decisiones G102
 * y G110). Sin él, una excepción al renderizar (p. ej. una respuesta 200 con una forma
 * inesperada) desmontaba TODA la aplicación: página en blanco, sin cabecera ni aviso
 * educativo. Con él, esa parte muestra un mensaje en español y el resto sigue funcionando.
 *
 *   <LimiteError nombre="3. Cointegración"><Pestana /></LimiteError>
 *   <LimiteError ambito="zona" nombre="la cabecera"><Cabecera /></LimiteError>
 *   <LimiteError ambito="raiz" nombre="el laboratorio" alReintentar={reiniciar}>…
 *
 * El de toda la App (`ambito="raiz"`) es el último recurso: añade el aviso educativo y su
 * «Volver a intentarlo» llama antes a `alReintentar` (vaciar el estado que provocó el fallo),
 * porque volver a dibujar lo mismo volvería a fallar. Por lo mismo, una zona solo ofrece
 * «Volver a intentarlo» si tiene `alReintentar`, y su texto dice qué hace (`textoReintento`;
 * decisión G114). Una pestaña sí: volver a montarla reinicia su estado local.
 *
 * El detalle del error se describe en español; el mensaje original del navegador (en inglés)
 * queda plegado, para informar del fallo. Tras «Volver a intentarlo», si el foco se perdió
 * (el botón desaparece con el mensaje y el panel lateral puede no volver a dibujarse), pasa
 * al área de trabajo (`idFoco`, por defecto `#contenido`; decisión G120) o, si el reintento
 * vuelve a fallar, al primer botón del nuevo mensaje (decisión G122).
 */
export class LimiteError extends Component<
  {
    nombre: string;
    ambito?: AmbitoLimite;
    /** Se llama al pulsar «Volver a intentarlo», antes de volver a dibujar. */
    alReintentar?: () => void;
    /** Qué hace `alReintentar`, para el texto de una zona («borra el último análisis…»). */
    textoReintento?: string;
    /** Clases del contenedor del mensaje de una zona (para que ocupe su mismo sitio). */
    className?: string;
    /** Id del elemento que recibe el foco tras reintentar si se perdió (por defecto «contenido»). */
    idFoco?: string;
    children: ReactNode;
  },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Queda en la consola del navegador para quien quiera informar del fallo.
    console.error(`Error al mostrar «${this.props.nombre}»:`, error, info.componentStack);
  }

  /** Se pulsó «Volver a intentarlo» y aún no se ha resuelto dónde queda el foco. */
  private reintentado = false;
  private readonly mensaje = createRef<HTMLDivElement>();

  reintentar = () => {
    this.reintentado = true;
    this.props.alReintentar?.();
    this.setState({ error: null });
  };

  override componentDidUpdate(
    _previas: Readonly<LimiteError['props']>,
    previo: Readonly<{ error: Error | null }>,
  ) {
    const reintentado = this.reintentado;
    this.reintentado = false;
    if (!previo.error || (this.state.error && !reintentado)) return;
    // El botón «Volver a intentarlo» se desmontó con el mensaje: sin esto el foco del teclado
    // caía en <body> (WCAG 2.4.3; G120). Si el reintento volvió a fallar, el foco va al
    // primer botón del nuevo mensaje, para que el teclado siga en el mismo sitio (G122).
    const activo = document.activeElement;
    if (activo !== null && activo !== document.body && activo.isConnected) return;
    if (this.state.error) this.mensaje.current?.querySelector('button')?.focus();
    else document.getElementById(this.props.idFoco ?? ID_FOCO_POR_DEFECTO)?.focus();
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const ambito = this.props.ambito ?? 'pestana';
    const { alReintentar, textoReintento } = this.props;
    const puedeReintentar = ambito !== 'zona' || alReintentar !== undefined;
    const { titulo, texto } = TEXTOS[ambito](
      this.props.nombre,
      alReintentar ? textoReintento : undefined,
    );
    const mensaje = (
      <div
        ref={this.mensaje}
        role="alert"
        data-testid={ambito === 'pestana' ? 'error-pestana' : `error-${ambito}`}
        className="space-y-2 rounded-md border border-bloqueo-borde bg-bloqueo-fondo px-4 py-3 text-sm text-tinta"
      >
        <p className="font-semibold text-bloqueo">
          <span aria-hidden="true">⛔ </span>
          {titulo}
        </p>
        <p>{texto}</p>
        <p className="text-xs text-tinta-suave" data-testid="detalle-error">
          Qué falló: {describirError(error)}
        </p>
        {error.name !== 'ApiError' && (
          <details className="text-xs text-tinta-suave">
            <summary className="cursor-pointer">
              Mensaje técnico del navegador (en inglés), para informar del fallo
            </summary>
            <p lang="en" className="mt-1 font-mono break-all">
              {error.name}: {error.message}
            </p>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          {puedeReintentar && (
            <Boton variante="primario" onClick={this.reintentar}>
              Volver a intentarlo
            </Boton>
          )}
          <Boton
            variante={puedeReintentar ? 'secundario' : 'primario'}
            onClick={() => window.location.reload()}
          >
            Recargar la página
          </Boton>
        </div>
      </div>
    );
    if (ambito === 'zona') {
      return (
        <div className={this.props.className ?? 'mx-auto w-full max-w-[1600px] p-4'}>{mensaje}</div>
      );
    }
    if (ambito === 'pestana') return mensaje;
    return (
      <div className="min-h-screen bg-fondo text-tinta">
        <AvisoEducativo variante="banda" />
        <div className="mx-auto max-w-[1600px] p-4">{mensaje}</div>
      </div>
    );
  }
}
