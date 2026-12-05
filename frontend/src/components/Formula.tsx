import katex from 'katex';
import { useMemo } from 'react';

import { cx } from '@/lib/cx';

/**
 * Fórmula LaTeX renderizada con KaTeX (empaquetado: funciona sin internet).
 *
 *   <Formula tex="dX_t = \theta(\mu - X_t)\,dt + \sigma\,dW_t" bloque />
 *   <Formula tex="\beta" />   (en línea, dentro de un párrafo)
 *
 * Si el LaTeX tiene un error se muestra el código en rojo en lugar de romper la página.
 * La salida incluye MathML para lectores de pantalla; `etiqueta` añade una lectura en
 * palabras («theta por mu menos X…») cuando la fórmula es importante.
 */
export function Formula({
  tex,
  bloque = false,
  etiqueta,
  className,
}: {
  tex: string;
  /** true: fórmula centrada en su propia línea (displayMode). */
  bloque?: boolean;
  /** Descripción en palabras para lectores de pantalla. */
  etiqueta?: string;
  className?: string;
}) {
  const html = useMemo(
    () =>
      katex.renderToString(tex, {
        displayMode: bloque,
        throwOnError: false,
        output: 'htmlAndMathml',
        strict: 'ignore',
        trust: false,
      }),
    [tex, bloque],
  );
  const Etiqueta = bloque ? 'div' : 'span';
  return (
    <Etiqueta
      data-testid="formula"
      className={cx(bloque && 'formula-bloque', className)}
      {...(etiqueta ? { role: 'img', 'aria-label': etiqueta } : {})}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
