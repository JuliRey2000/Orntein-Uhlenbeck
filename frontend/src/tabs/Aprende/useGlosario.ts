import { useLab, useOperacion } from '@/store';

/** Glosario de la API (lo carga la App al arrancar) con su estado de carga y error. */
export function useGlosario() {
  const glosario = useLab((s) => s.glosario);
  const recargar = useLab((s) => s.cargarGlosario);
  const { cargando, error } = useOperacion('glosario');
  return { glosario, cargando, error, recargar };
}
