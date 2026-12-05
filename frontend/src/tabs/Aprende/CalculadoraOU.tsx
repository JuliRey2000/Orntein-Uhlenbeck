import { useState } from 'react';

import { Aviso, CampoNumero, Dato, ListaDatos, TablaDatos, Tarjeta } from '@/components';
import { formatDias, formatNumber, formatZ } from '@/lib/format';

import {
  sigmaEq,
  tablaCondicional,
  tiempoCaminoMedio,
  vidaMedia,
  type FilaCondicional,
} from './ejemplos';

const n4 = (x: number) => formatNumber(x, 4);

/**
 * Calculadora teórica del OU: con λ, σ y el z de partida muestra b, σ_eq, vida media y la
 * media e intervalo condicionales a 1, 5, 20 días y a la vida media. μ = 0 sin pérdida de
 * generalidad (todo se mide como desviación respecto de la referencia).
 */
export function CalculadoraOU({
  vidaMin = 1,
  vidaMax = 126,
}: {
  vidaMin?: number;
  vidaMax?: number;
}) {
  const [lam, setLam] = useState(0.05);
  const [sigma, setSigma] = useState(0.02);
  const [z0, setZ0] = useState(2);

  const se = sigmaEq(lam, sigma);
  const vida = vidaMedia(lam);
  const b = Math.exp(-lam);
  const horizontes = [1, 5, 20, Math.round(vida * 10) / 10].sort((x, y) => x - y);
  const filas = tablaCondicional({ lam, mu: 0, sigma }, z0 * se, [...new Set(horizontes)]);
  const camino = z0 > 0.5 ? tiempoCaminoMedio(z0, 0.5, lam) : null;

  return (
    <Tarjeta
      titulo="Calculadora: el OU con tus parámetros"
      ayuda="Valores teóricos de un OU con estos parámetros (μ = 0). No es un análisis de ningún par."
    >
      <div className="space-y-4 text-sm" data-testid="calculadora-ou">
        <div className="grid gap-3 sm:grid-cols-3">
          <CampoNumero
            etiqueta="λ (por día)"
            valor={lam}
            onCambio={(v) => v !== null && setLam(v)}
            min={0.0001}
            max={10}
            decimales={4}
            ayuda="Velocidad de reversión: cada día la desviación esperada se multiplica por e^(−λ)."
          />
          <CampoNumero
            etiqueta="σ (ruido)"
            valor={sigma}
            onCambio={(v) => v !== null && setSigma(v)}
            min={0.000001}
            max={10}
            decimales={6}
            ayuda="Intensidad del ruido, en unidades del spread por raíz de día."
          />
          <CampoNumero
            etiqueta="z de partida"
            valor={z0}
            onCambio={(v) => v !== null && setZ0(v)}
            min={-10}
            max={10}
            decimales={2}
            ayuda="Distancia inicial a la referencia μ, en desviaciones estacionarias (σ_eq)."
          />
        </div>
        <ListaDatos>
          <Dato etiqueta="b = e^(−λ)" valor={n4(b)} ayuda="Coeficiente AR(1) diario exacto." />
          <Dato
            etiqueta="σ_eq = σ/√(2λ)"
            valor={n4(se)}
            ayuda="Tamaño típico de las desviaciones a largo plazo."
          />
          <Dato
            etiqueta="Vida media = ln 2/λ"
            valor={formatDias(vida)}
            ayuda="Días para que la desviación ESPERADA se reduzca a la mitad."
          />
          <Dato
            etiqueta={`Camino medio de z = ${formatZ(z0)} a 0,5`}
            valor={camino === null ? 'No aplica' : formatDias(camino)}
            ayuda="Tiempo que tarda la media condicional en ir del z de partida a 0,5: ln(z/0,5)/λ."
          />
        </ListaDatos>
        {(vida < vidaMin || vida > vidaMax) && (
          <Aviso tono="advertencia" titulo="Vida media fuera del rango operable">
            Con datos diarios, una vida media menor que {formatDias(vidaMin, { decimales: 0 })} no
            se puede operar ni estimar bien, y una mayor que {formatDias(vidaMax, { decimales: 0 })}{' '}
            es demasiado lenta para este horizonte. El laboratorio lo marcaría como razón de
            descarte.
          </Aviso>
        )}
        <TablaDatos<FilaCondicional>
          titulo="Media e intervalo del 95 % condicionales al valor de partida"
          densa
          filas={filas}
          claveFila={(f) => String(f.h)}
          columnas={[
            {
              clave: 'h',
              titulo: 'h (días)',
              ayuda: 'Horizonte en días de negociación desde el valor de partida.',
              numerica: true,
              valor: (f) => formatNumber(f.h, { decimales: 1, minDecimales: 0 }),
            },
            {
              clave: 'media',
              titulo: 'Media condicional',
              ayuda: 'Valor esperado dentro de h días: μ + (X₀ − μ)·e^(−λh).',
              numerica: true,
              valor: (f) => n4(f.media),
            },
            {
              clave: 'z',
              titulo: 'z esperado',
              ayuda: 'z de la media condicional: z de partida·e^(−λh).',
              numerica: true,
              valor: (f) => formatZ(f.z),
            },
            {
              clave: 'desv',
              titulo: 'Desviación',
              ayuda: 'Desviación estándar condicional: σ_eq·√(1 − e^(−2λh)).',
              numerica: true,
              valor: (f) => n4(f.desv),
            },
            {
              clave: 'ic',
              titulo: 'Intervalo 95 %',
              ayuda:
                'Media condicional ± 1,96 desviaciones condicionales, suponiendo parámetros exactos.',
              numerica: true,
              valor: (f) => `[${n4(f.inferior)} ; ${n4(f.superior)}]`,
              className: 'whitespace-nowrap',
            },
          ]}
        />
        <p className="text-tinta-suave">
          Lectura: la media se acerca a la referencia, pero el intervalo crece hasta ±1,96·σ_eq. La
          reversión es una tendencia de la media, no una promesa para cada trayectoria. Puedes ver
          muchas trayectorias con estos parámetros en 7. Simulación sintética.
        </p>
      </div>
    </Tarjeta>
  );
}
