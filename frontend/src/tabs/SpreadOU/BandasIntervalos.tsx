/**
 * Tres cosas que se confunden con facilidad (decisión O3): bandas estacionarias, intervalos
 * predictivos condicionales e incertidumbre de los parámetros (no incluida en la v1).
 */
import type { BandsOut, OUForecast, OUValidOut } from '@/api';
import { Aviso, EtiquetaSintetico, Seccion, TablaDatos } from '@/components';
import { formatDias, formatPorcentaje } from '@/lib/format';

import { formatValor } from './utilidades';

interface FilaComparacion {
  clave: string;
  nombre: string;
  pregunta: string;
  dependeDeHoy: string;
  ancho: string;
  enV1: string;
}

export function BandasIntervalos({
  bandas,
  pronosticos,
  ou,
  sintetico,
}: {
  bandas: BandsOut;
  pronosticos: readonly OUForecast[];
  ou: OUValidOut;
  sintetico: boolean;
}) {
  const primero = pronosticos[0];
  const ultimo = pronosticos.at(-1);
  const nivel = primero?.level ?? 0.95;
  const anchoBanda2 = bandas.upper2 - bandas.lower2;

  const filas: FilaComparacion[] = [
    {
      clave: 'bandas',
      nombre: 'Bandas estacionarias μ ± k·σ_eq',
      pregunta: '¿Dónde se mueve el spread a largo plazo?',
      dependeDeHoy: 'No: son fijas.',
      ancho: `Constante: μ ± 2·σ_eq mide ${formatValor(anchoBanda2)} de punta a punta.`,
      enV1: 'Sí (gráfico del spread y z-score).',
    },
    {
      clave: 'intervalos',
      nombre: 'Intervalos predictivos condicionales',
      pregunta: '¿Dónde podría estar dentro de h días, partiendo del valor de hoy?',
      dependeDeHoy: 'Sí: se centran en la media condicional.',
      ancho:
        primero && ultimo
          ? `Crece con h: ${formatValor(primero.upper - primero.lower)} a ${formatDias(primero.horizon, { unidad: 'día', decimales: 0 })} y ${formatValor(ultimo.upper - ultimo.lower)} a ${formatDias(ultimo.horizon, { unidad: 'día', decimales: 0 })} (nivel ${formatPorcentaje(nivel, 0)}).`
          : 'Crece con h hasta igualar el de la distribución estacionaria.',
      enV1: 'Sí (sección 6).',
    },
    {
      clave: 'parametros',
      nombre: 'Incertidumbre de los parámetros',
      pregunta: '¿Cuánto podrían diferir λ, μ y σ de los verdaderos?',
      dependeDeHoy: 'No: depende de la longitud de la formación.',
      ancho:
        ou.mu_se != null
          ? `Por ejemplo, el error estándar de μ es ${formatValor(ou.mu_se)} (frente a σ_eq = ${formatValor(ou.sigma_eq)}).`
          : 'Se reduce con más datos de formación.',
      enV1: 'No incluida en esta versión.',
    },
  ];

  return (
    <Seccion
      id="ou-bandas-intervalos"
      titulo="9. Bandas, intervalos e incertidumbre: no son lo mismo"
      descripcion={
        <p>
          Las tres describen incertidumbre, pero responden a preguntas distintas. Confundirlas lleva
          a leer una banda estacionaria como un pronóstico de mañana o a creer que un intervalo
          incluye todo lo que no sabemos.
        </p>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      <TablaDatos<FilaComparacion>
        titulo="Bandas estacionarias, intervalos predictivos e incertidumbre de parámetros"
        filas={filas}
        claveFila={(f) => f.clave}
        columnas={[
          { clave: 'nombre', titulo: 'Qué', valor: (f) => <strong>{f.nombre}</strong> },
          { clave: 'pregunta', titulo: 'Responde a', valor: (f) => f.pregunta },
          { clave: 'hoy', titulo: '¿Depende del valor de hoy?', valor: (f) => f.dependeDeHoy },
          { clave: 'ancho', titulo: 'Ancho con estos datos', valor: (f) => f.ancho },
          { clave: 'v1', titulo: '¿Incluida?', valor: (f) => f.enV1 },
        ]}
      />
      {bandas.note && (
        <p className="text-sm" data-testid="nota-bandas">
          {bandas.note}
        </p>
      )}
      <Aviso tono="advertencia" titulo="Incertidumbre de los parámetros: no incluida en la v1">
        Las bandas y los intervalos usan λ, μ y σ estimados como si fueran exactos. En la realidad
        se estimaron con una muestra finita, así que tanto las bandas como los intervalos deberían
        ser más anchos de lo que se dibuja.
      </Aviso>
    </Seccion>
  );
}
