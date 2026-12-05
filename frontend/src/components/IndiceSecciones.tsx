/**
 * Índice de una pestaña: botones que desplazan hasta cada sección. No usa enlaces con «#»
 * porque el hash de la URL identifica la pestaña activa (un enlace #seccion sacaría al
 * usuario de la pestaña). Respeta «prefers-reduced-motion».
 *
 *   <IndiceSecciones entradas={[{ id: 'ou-validez', texto: '2. ¿Es un OU?' }]} />
 */
import { desplazarASeccion } from '@/lib/desplazar';

export interface EntradaIndice {
  /** id del elemento de destino (normalmente el `id` de una `Seccion`). */
  id: string;
  texto: string;
}

export function IndiceSecciones({
  entradas,
  etiqueta = 'Secciones de esta pestaña',
}: {
  entradas: readonly EntradaIndice[];
  etiqueta?: string;
}) {
  return (
    <nav aria-label={etiqueta} className="text-sm">
      <ul className="flex flex-wrap gap-x-1 gap-y-1">
        {entradas.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className="rounded px-2 py-0.5 text-acento hover:bg-acento-suave"
              onClick={() => desplazarASeccion(e.id)}
            >
              {e.texto}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
