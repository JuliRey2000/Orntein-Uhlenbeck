import { TablaDatos } from '@/components';
import { formatPorcentaje } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import {
  correlacionCointegradoBaja,
  desviacionAcumulada,
  desviacionDiariaSpread,
  rendimientosLog,
  rendimientosSimples,
} from '../ejemplos';
import { fijo } from '../formato';
import { SeccionAprende } from '../SeccionAprende';
import { useGlosario } from '../useGlosario';

const PRECIOS = [100, 110, 100] as const;

export function Fundamentos() {
  const { glosario } = useGlosario();
  const log = rendimientosLog(PRECIOS);
  const simples = rendimientosSimples(PRECIOS);
  const filasRend = [
    { tramo: '100 → 110', simple: simples[0] ?? 0, log: log[0] ?? 0 },
    { tramo: '110 → 100', simple: simples[1] ?? 0, log: log[1] ?? 0 },
  ];
  const dSpread = desviacionDiariaSpread(0.01, 0.9);
  const cbc = correlacionCointegradoBaja(0.01, 0.5, 0.03);

  const preguntas = [
    {
      clave: 'correlacion',
      concepto: 'Correlación',
      pregunta: '¿Se mueven juntos día a día?',
      sobre: 'Rendimientos',
      herramienta: 'Pearson, Spearman (2. Correlaciones)',
    },
    {
      clave: 'cointegracion',
      concepto: 'Cointegración',
      pregunta: '¿Hay una combinación de sus log-precios que vuelve a un nivel estable?',
      sobre: 'Niveles (log-precios)',
      herramienta: 'Engle–Granger (3. Cointegración y ranking)',
    },
    {
      clave: 'aptitud_ou',
      concepto: 'Aptitud para OU',
      pregunta: '¿Ese spread revierte a una velocidad medible y útil?',
      sobre: 'El spread',
      herramienta: 'AR(1)/OU, vida media, diagnóstico (4. Spread y modelo OU)',
    },
  ];

  return (
    <SeccionAprende
      id="aprende-fundamentos"
      descripcion="Antes de cualquier prueba conviene separar tres preguntas. Confundirlas es el error más común en el trading de pares."
    >
      <Tema titulo="Rendimientos logarítmicos">
        <Intuicion>
          <p>
            Para saber si dos activos se mueven juntos día a día se comparan sus{' '}
            <strong>rendimientos</strong>, no sus precios: los precios tienen tendencia, y dos
            series con tendencia parecen relacionadas aunque no tengan nada que ver. El rendimiento
            logarítmico se <strong>suma en el tiempo</strong> y es <strong>simétrico</strong>: subir
            y volver al mismo precio suma cero.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            { tex: 'r_t = \\ln\\frac{P_t}{P_{t-1}} = \\ln P_t - \\ln P_{t-1}' },
            { tex: 'r_{t+1} + \\dots + r_{t+k} = \\ln\\frac{P_{t+k}}{P_t}' },
          ]}
        />
        <Ejemplo titulo="un precio que sube y vuelve">
          <TablaDatos
            titulo="Rendimientos de 100 → 110 → 100"
            densa
            filas={filasRend}
            claveFila={(f) => f.tramo}
            columnas={[
              { clave: 'tramo', titulo: 'Tramo', valor: (f) => f.tramo },
              {
                clave: 'simple',
                titulo: 'Simple',
                numerica: true,
                valor: (f) => formatPorcentaje(f.simple, 2, { signo: true }),
              },
              {
                clave: 'log',
                titulo: 'Logarítmico',
                numerica: true,
                valor: (f) => fijo(f.log, 4),
              },
            ]}
          />
          <p>
            Suma de los simples:{' '}
            {formatPorcentaje((simples[0] ?? 0) + (simples[1] ?? 0), 2, { signo: true })} (engañoso:
            el precio no cambió). Suma de los logarítmicos: {fijo((log[0] ?? 0) + (log[1] ?? 0), 4)}
            .
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            Los rendimientos logarítmicos se suman en el <strong>tiempo</strong>, no entre activos.
            Por eso el PnL en dinero nunca se calcula a partir del spread logarítmico (tema 9). Las
            fechas sin precio no se rellenan: el rendimiento siguiente abarca el hueco.
          </p>
        </Cuidado>
      </Tema>

      <Tema titulo="Correlación, cointegración y aptitud para OU">
        <Intuicion>
          <TablaDatos
            titulo="Tres preguntas distintas"
            densa
            filas={preguntas}
            claveFila={(f) => f.clave}
            columnas={[
              {
                clave: 'concepto',
                titulo: 'Concepto',
                valor: (f) => <strong>{f.concepto}</strong>,
              },
              {
                clave: 'pregunta',
                titulo: 'Pregunta',
                valor: (f) => f.pregunta,
                className: 'min-w-[14rem]',
              },
              { clave: 'sobre', titulo: 'Se mide sobre', valor: (f) => f.sobre },
              {
                clave: 'herramienta',
                titulo: 'Herramienta',
                valor: (f) => f.herramienta,
                className: 'min-w-[12rem]',
              },
            ]}
          />
          {glosario && (
            <ul className="list-disc space-y-1 pl-5" data-testid="conceptos-glosario">
              {preguntas.map((p) =>
                glosario.concepts[p.clave] ? (
                  <li key={p.clave}>{glosario.concepts[p.clave]}</li>
                ) : null,
              )}
            </ul>
          )}
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\rho = \\frac{\\sum_t (r_{A,t}-\\bar r_A)(r_{B,t}-\\bar r_B)}{\\sqrt{\\sum_t (r_{A,t}-\\bar r_A)^2\\,\\sum_t (r_{B,t}-\\bar r_B)^2}}',
              etiqueta: 'Correlación de Pearson entre los rendimientos de A y de B',
            },
            {
              tex: '\\operatorname{Var}(\\Delta \\text{spread}) = \\sigma_A^2 + \\sigma_B^2 - 2\\rho\\,\\sigma_A\\sigma_B',
            },
          ]}
        >
          <p>
            Spearman aplica la misma fórmula a los rangos (posiciones ordenadas) y es menos sensible
            a los días extremos.
          </p>
        </Ecuaciones>
        <Ejemplo titulo="muy correlacionados y NO cointegrados">
          <p>
            Dos paseos aleatorios con volatilidad diaria del 1 % y correlación de sus cambios ρ =
            0,9. La desviación diaria del spread ln A − ln B es √(0,01² + 0,01² − 2·0,9·0,01·0,01) ≈{' '}
            {formatPorcentaje(dSpread, 2)}. Ese spread también es un paseo aleatorio: su dispersión
            crece sin límite.
          </p>
          <TablaDatos
            titulo="Desviación típica acumulada del spread"
            densa
            filas={[1, 250, 1000]}
            claveFila={(d) => String(d)}
            columnas={[
              {
                clave: 'dias',
                titulo: 'Días transcurridos',
                numerica: true,
                valor: (d) => fijo(d, 0),
              },
              {
                clave: 'desv',
                titulo: 'Desviación acumulada',
                numerica: true,
                valor: (d) => formatPorcentaje(desviacionAcumulada(dSpread, d), d === 1 ? 2 : 1),
              },
            ]}
          />
        </Ejemplo>
        <Ejemplo titulo="cointegrados con correlación baja">
          <p>
            ln A = α + β·ln B + X, con B un paseo de volatilidad diaria 1 %, β = 1 y X un OU con λ =
            0,5 y σ = 0,03. Entonces σ_eq = {formatPorcentaje(cbc.sigmaEq, 1)}, el cambio diario del
            OU tiene desviación ≈ {formatPorcentaje(cbc.desvDeltaX, 2)} y la correlación de los
            rendimientos es solo ≈ {fijo(cbc.corr, 2)}. Aun así el spread siempre vuelve: su vida
            media es {fijo(cbc.vidaMedia, 2)} días.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            {glosario?.correlation_note ??
              'La correlación es un filtro exploratorio opcional: nunca prueba la cointegración.'}{' '}
            Y que un par esté cointegrado no dice a qué velocidad revierte: con una vida media de
            300 días está cointegrado y no sirve para un horizonte de semanas.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
