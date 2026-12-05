/**
 * Tres conceptos distintos, separados visualmente (sección 3): correlación,
 * cointegración y aptitud para OU. Cada uno responde a una pregunta diferente y se
 * evalúa en una pestaña distinta.
 */
import { Aviso, Boton, Formula, Seccion } from '@/components';
import { irAPestana, nombrePestana, type PestanaId } from '@/lib/pestanas';
import { useLab } from '@/store';

interface Concepto {
  clave: 'correlacion' | 'cointegracion' | 'aptitud_ou';
  numero: number;
  nombre: string;
  pregunta: string;
  /** Texto de respaldo si el glosario de la API no se cargó. */
  respaldo: string;
  /** En dos líneas (gathered): en una sola no cabía en la tarjeta a 1280 px. */
  formula: string;
  noDice: string;
  pestana: PestanaId;
}

const CONCEPTOS: Concepto[] = [
  {
    clave: 'correlacion',
    numero: 1,
    nombre: 'Correlación',
    pregunta: '¿Se mueven juntos día a día?',
    respaldo: 'Correlación: los activos se mueven juntos día a día (rendimientos).',
    formula: String.raw`\begin{gathered}\rho = \operatorname{corr}(r_A, r_B) \\ r_t = \ln\frac{P_t}{P_{t-1}}\end{gathered}`,
    noDice: 'No dice si, tras separarse, los precios vuelven a acercarse.',
    pestana: 'correlaciones',
  },
  {
    clave: 'cointegracion',
    numero: 2,
    nombre: 'Cointegración',
    pregunta: '¿Hay una relación de largo plazo entre los precios?',
    respaldo:
      'Cointegración: existe una relación de largo plazo entre sus (log)precios; el spread tiende a volver.',
    formula: String.raw`\begin{gathered}\ln A_t = \alpha + \beta \ln B_t + X_t \\ X_t \text{ estacionario}\end{gathered}`,
    noDice: 'No dice cuánto tarda el spread en volver ni si compensa operarlo.',
    pestana: 'cointegracion',
  },
  {
    clave: 'aptitud_ou',
    numero: 3,
    nombre: 'Aptitud para OU',
    pregunta: '¿La vuelta es medible y lo bastante rápida para operar?',
    respaldo:
      'Aptitud para OU: el spread se comporta como un proceso con reversión medible y una vida media útil para operar.',
    formula: String.raw`\begin{gathered}dX_t = \lambda(\mu - X_t)\,dt + \sigma\,dW_t \\ t_{1/2} = \frac{\ln 2}{\lambda}\end{gathered}`,
    noDice: 'No garantiza que la relación se mantenga fuera de la muestra estudiada.',
    pestana: 'spread-ou',
  },
];

export function Conceptos() {
  const conceptos = useLab((s) => s.glosario?.concepts);
  const nota = useLab((s) => s.glosario?.correlation_note);

  return (
    <Seccion
      id="tres-conceptos"
      titulo="Tres preguntas distintas"
      descripcion={
        <p>
          Que dos activos «se parezcan» puede significar tres cosas muy diferentes. Conviene no
          mezclarlas: un par puede cumplir una y fallar en las otras.
        </p>
      }
    >
      <ol className="grid gap-3 lg:grid-cols-3" aria-label="Tres conceptos distintos">
        {CONCEPTOS.map((c) => (
          <li
            key={c.clave}
            data-testid={`concepto-${c.clave}`}
            className="flex flex-col gap-2 rounded-lg border-2 border-borde bg-superficie p-4 text-sm"
          >
            <p className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-tinta text-sm font-bold"
              >
                {c.numero}
              </span>
              <span className="text-base font-bold">{c.nombre}</span>
            </p>
            <p className="font-semibold">{c.pregunta}</p>
            <p>{conceptos?.[c.clave] ?? c.respaldo}</p>
            <Formula tex={c.formula} bloque etiqueta={`Fórmula: ${c.nombre}`} />
            {c.clave === 'aptitud_ou' && (
              <p className="text-xs text-tinta-suave">
                λ es la velocidad de reversión y μ la referencia estadística del modelo (no un
                «valor justo»).
              </p>
            )}
            <p className="text-tinta-suave">
              <strong>Lo que no dice:</strong> {c.noDice}
            </p>
            <div className="mt-auto pt-1">
              {c.pestana === 'correlaciones' ? (
                <p className="text-xs font-medium text-tinta-suave">Se explora en esta pestaña.</p>
              ) : (
                <Boton tamano="sm" variante="sutil" onClick={() => irAPestana(c.pestana)}>
                  Se evalúa en {nombrePestana(c.pestana)}
                </Boton>
              )}
            </div>
          </li>
        ))}
      </ol>
      <Aviso tono="advertencia" titulo="La correlación nunca prueba la cointegración">
        <p>
          {nota ??
            'La correlación es un filtro exploratorio opcional: nunca prueba la cointegración. Dos activos muy correlacionados pueden no estar cointegrados, y al revés.'}
        </p>
      </Aviso>
    </Seccion>
  );
}
