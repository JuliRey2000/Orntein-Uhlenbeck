import { Component, type ErrorInfo, type ReactNode } from 'react';

import { AvisoEducativo } from './AvisoEducativo';
import { Boton } from './Controles';

/**
 * Límite de errores (Error Boundary) de una pestaña (decisión G102). Sin él, una excepción
 * al renderizar (p. ej. una respuesta 200 con una forma inesperada) desmontaba TODA la
 * aplicación: página en blanco, sin cabecera ni aviso educativo. Con él, la pestaña muestra
 * un mensaje en español y el resto de la interfaz sigue funcionando; la cabecera y el aviso
 * quedan fuera del límite.
 *
 *   <LimiteError nombre="3. Cointegración"><Pestana /></LimiteError>
 *
 * `aviso` añade el aviso educativo al mensaje: lo usa el límite de toda la App (main.tsx),
 * que es el último recurso si falla la propia cabecera.
 */
export class LimiteError extends Component<
  { nombre: string; aviso?: boolean; children: ReactNode },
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

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const mensaje = (
      <div
        role="alert"
        data-testid="error-pestana"
        className="space-y-2 rounded-md border border-bloqueo-borde bg-bloqueo-fondo px-4 py-3 text-sm text-tinta"
      >
        <p className="font-semibold text-bloqueo">
          <span aria-hidden="true">⛔ </span>
          Algo falló al mostrar «{this.props.nombre}»
        </p>
        <p>
          La pestaña recibió datos que no esperaba o encontró un error interno. El resto del
          laboratorio sigue funcionando: puedes volver a intentarlo, ir a otra pestaña o recargar la
          página (se perderán el par elegido y el análisis).
        </p>
        <p className="font-mono text-xs break-all text-tinta-suave">Detalle: {error.message}</p>
        <div className="flex flex-wrap gap-2">
          <Boton variante="primario" onClick={() => this.setState({ error: null })}>
            Volver a intentarlo
          </Boton>
          <Boton onClick={() => window.location.reload()}>Recargar la página</Boton>
        </div>
      </div>
    );
    if (!this.props.aviso) return mensaje;
    return (
      <div className="min-h-screen bg-fondo text-tinta">
        <AvisoEducativo variante="banda" />
        <div className="mx-auto max-w-[1600px] p-4">{mensaje}</div>
      </div>
    );
  }
}
