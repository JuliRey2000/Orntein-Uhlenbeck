import { useId, useRef, type ReactNode } from 'react';

import { cx } from '@/lib/cx';

import { Boton } from './Controles';

export interface PropsSelectorArchivo {
  /** Etiqueta visible del campo (p. ej. «Archivo CSV»); puede llevar un `InfoTooltip`. */
  etiqueta: ReactNode;
  /** Archivo elegido (o null). */
  archivo: File | null;
  /** Se llama al elegir un archivo (o null si se cancela la elección). */
  onElegir: (archivo: File | null) => void;
  /** Tipos aceptados (atributo `accept`), p. ej. `.csv,text/csv`. */
  accept?: string;
  /** Texto tras el nombre del archivo elegido (p. ej. el tamaño). */
  detalle?: ReactNode;
  deshabilitado?: boolean;
  /** Marca el campo como erróneo (`aria-invalid` en el botón). */
  invalido?: boolean;
  /** `data-testid` de la entrada nativa (para `setInputFiles` en las pruebas). */
  testId?: string;
  className?: string;
}

/**
 * Selector de archivo en español: la entrada nativa queda oculta (su texto, «Choose File / No
 * file chosen», depende del idioma del navegador, no del de la página) y se abre con el botón
 * «Elegir archivo…»; debajo, «Ningún archivo elegido» o el nombre del archivo (decisión G65).
 * Es el único selector de archivos de la interfaz: lo usan «Subir un CSV» (pestaña 1) y
 * «Reproducir un run_config.json» (pestaña 8) (decisión G93).
 */
export function SelectorArchivo({
  etiqueta,
  archivo,
  onElegir,
  accept,
  detalle,
  deshabilitado,
  invalido,
  testId,
  className,
}: PropsSelectorArchivo) {
  const idEtiqueta = useId();
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <div className={cx('space-y-2', className)}>
      <p id={idEtiqueta} className="flex items-center gap-1 text-sm font-medium">
        {etiqueta}
      </p>
      <input
        ref={entrada}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-hidden="true"
        data-testid={testId}
        onChange={(e) => {
          onElegir(e.target.files?.[0] ?? null);
          // Permite volver a elegir el mismo archivo (p. ej. tras corregirlo en disco).
          e.target.value = '';
        }}
        className="sr-only"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Boton
          variante="secundario"
          aria-describedby={idEtiqueta}
          aria-invalid={invalido ? true : undefined}
          disabled={deshabilitado}
          onClick={() => entrada.current?.click()}
        >
          {archivo ? 'Elegir otro archivo…' : 'Elegir archivo…'}
        </Boton>
        <span className="text-sm text-tinta-suave" role="status">
          {archivo ? (
            <>
              Elegido: <span className="font-mono break-all">{archivo.name}</span>
              {detalle}
            </>
          ) : (
            'Ningún archivo elegido'
          )}
        </span>
      </div>
    </div>
  );
}
