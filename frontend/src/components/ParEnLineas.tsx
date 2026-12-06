/**
 * Los dos símbolos de un par sin partirlos por dentro: en una tabla estrecha el salto de
 * línea cae entre los dos símbolos, nunca en los guiones de uno largo (p. ej.
 * SINT-U99E3B79F-A o SINT-UNI-07). Con espacio suficiente quedan en una sola línea.
 * Compartido (G82): estudios, comparación y tablas del ranking.
 */
export function ParEnLineas({ simbolos }: { simbolos: readonly string[] | string }) {
  const lista = typeof simbolos === 'string' ? simbolos.split(' / ') : simbolos;
  return (
    <span>
      {lista.map((s, i) => (
        <span key={`${i}-${s}`}>
          <span className="whitespace-nowrap">
            {s}
            {i < lista.length - 1 ? ' /' : ''}
          </span>
          {i < lista.length - 1 ? ' ' : ''}
        </span>
      ))}
    </span>
  );
}
