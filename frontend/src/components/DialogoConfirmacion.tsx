/**
 * Diálogo modal de confirmación con <dialog> nativo (foco atrapado, Escape = cancelar).
 * Si el navegador no tiene showModal (p. ej. jsdom en las pruebas), se abre con el
 * atributo «open». Se monta solo mientras está abierto.
 *
 * Al cerrarse devuelve el foco al elemento que lo tenía al abrirse (decisión G101): el
 * diálogo se desmonta antes de cerrarse y el navegador no lo hacía, así que el foco
 * acababa en <body>.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';

import { Boton } from './Controles';

export function DialogoConfirmacion({
  titulo,
  children,
  textoConfirmar,
  textoCancelar = 'Cancelar',
  peligro = false,
  cargando = false,
  onConfirmar,
  onCancelar,
  testId,
}: {
  titulo: string;
  children: ReactNode;
  textoConfirmar: string;
  textoCancelar?: string;
  /** Acción irreversible o con consecuencias (botón rojo). */
  peligro?: boolean;
  cargando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idCuerpo = useId();
  const refCancelar = useRef(onCancelar);

  useEffect(() => {
    refCancelar.current = onCancelar;
  }, [onCancelar]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else {
      d.setAttribute('open', '');
    }
    d.querySelector<HTMLButtonElement>('[data-cancelar]')?.focus();
    const alCancelar = (e: Event) => {
      e.preventDefault();
      refCancelar.current();
    };
    d.addEventListener('cancel', alCancelar);
    return () => {
      d.removeEventListener('cancel', alCancelar);
      if (typeof d.close === 'function' && d.open) d.close();
      if (anterior?.isConnected && anterior !== document.body) anterior.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      aria-describedby={idCuerpo}
      data-testid={testId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancelar();
        }
      }}
      // Las reglas base de Tailwind quitan el margin:auto con el que el navegador centra
      // el diálogo modal; m-auto lo restablece.
      className="m-auto max-h-[calc(100vh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-borde bg-superficie p-0 text-tinta shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-3 p-5">
        <h4 id={idTitulo} className="text-base font-bold">
          {titulo}
        </h4>
        <div id={idCuerpo} className="space-y-2 text-sm">
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Boton data-cancelar onClick={onCancelar} disabled={cargando}>
            {textoCancelar}
          </Boton>
          <Boton
            variante={peligro ? 'peligro' : 'primario'}
            cargando={cargando}
            onClick={onConfirmar}
          >
            {textoConfirmar}
          </Boton>
        </div>
      </div>
    </dialog>
  );
}
