/**
 * Parámetros del OU con sus unidades (λ, vida media, μ, σ, σ_eq) y los avisos de vida media
 * fuera de rango. SOLO se usa con un OU válido (sección 17): quien la llame debe comprobarlo
 * con `esOUValido`.
 */
import type { Cause, OUValidOut, SpreadType } from '@/api';
import { Aviso, Dato, EtiquetaSintetico, Formula, ListaDatos, Seccion } from '@/components';
import { formatDias, formatNumber } from '@/lib/format';

import { AYUDAS } from './textos';
import { aproxPorcentaje, formatValor, vidaMediaFueraDeRango } from './utilidades';

const CODIGOS_VIDA_MEDIA = new Set(['VIDA_MEDIA_LARGA', 'VIDA_MEDIA_CORTA']);

export function ParametrosOU({
  ou,
  spreadType,
  vidaMediaMax,
  vidaMediaMin,
  descartes,
  sintetico,
}: {
  ou: OUValidOut;
  spreadType: SpreadType;
  vidaMediaMax: number;
  vidaMediaMin: number;
  descartes: readonly Cause[];
  sintetico: boolean;
}) {
  const esLog = spreadType === 'log';
  const fuera = vidaMediaFueraDeRango(ou.half_life, vidaMediaMin, vidaMediaMax);
  const mensajesVidaMedia = descartes
    .filter((c) => CODIGOS_VIDA_MEDIA.has(c.code))
    .map((c) => c.message);
  const unidadTiempo = ou.units.time_unit || ou.time_unit;
  const desvio2 = 2 * ou.sigma_eq;
  const b = Math.exp(-ou.lam);

  return (
    <Seccion
      id="ou-parametros"
      titulo="4. Parámetros del OU y vida media"
      descripcion={
        <>
          <p>
            <strong>Intuición.</strong> λ dice qué tan fuerte es el tirón hacia μ; la vida media lo
            traduce a días: cuánto tarda, en promedio, una desviación en reducirse a la mitad. σ es
            el ruido diario y σ_eq el tamaño típico de las desviaciones cuando el proceso lleva
            tiempo funcionando. Todo se estima solo con la formación.
          </p>
          <Formula
            bloque
            tex={String.raw`\lambda = -\frac{\ln b}{\Delta t},\quad \mu = \frac{a}{1-b},\quad \sigma = \sqrt{\frac{2\lambda\, s^2}{1-b^2}},\quad \sigma_{eq} = \frac{\sigma}{\sqrt{2\lambda}},\quad t_{1/2} = \frac{\ln 2}{\lambda}`}
            etiqueta="lambda es menos el logaritmo de b dividido por delta t; mu es a dividido por uno menos b; sigma es la raíz de dos lambda por s cuadrado dividido por uno menos b al cuadrado; sigma de equilibrio es sigma dividido por la raíz de dos lambda; la vida media es logaritmo de 2 dividido por lambda."
          />
        </>
      }
      acciones={sintetico ? <EtiquetaSintetico /> : undefined}
    >
      <ListaDatos>
        <Dato
          etiqueta="λ (velocidad de reversión)"
          ayuda={AYUDAS.lam}
          valor={<span data-testid="valor-lambda">{formatValor(ou.lam)}</span>}
          unidad={ou.units.lam}
        />
        <Dato
          etiqueta="Vida media"
          ayuda={AYUDAS.vidaMedia}
          valor={
            <span data-testid="valor-vida-media">
              {formatDias(ou.half_life, { unidad: unidadTiempo })}
            </span>
          }
        />
        <Dato
          etiqueta="μ (referencia estadística del modelo)"
          ayuda={AYUDAS.mu}
          valor={<span data-testid="valor-mu">{formatValor(ou.mu)}</span>}
          unidad={ou.mu_se != null ? `${ou.units.mu} · EE ${formatValor(ou.mu_se)}` : ou.units.mu}
        />
        <Dato
          etiqueta="σ (ruido)"
          ayuda={AYUDAS.sigma}
          valor={<span data-testid="valor-sigma">{formatValor(ou.sigma)}</span>}
          unidad={ou.units.sigma}
        />
        <Dato
          etiqueta="σ_eq (desviación estacionaria)"
          ayuda={AYUDAS.sigmaEq}
          valor={<span data-testid="valor-sigma-eq">{formatValor(ou.sigma_eq)}</span>}
          unidad={`${ou.units.sigma_eq}${esLog ? ` · ${aproxPorcentaje(ou.sigma_eq, true)}` : ''}`}
        />
      </ListaDatos>

      <Aviso tono="info" titulo="Ejemplo con estos números">
        <p>
          b = e<sup>−λ</sup> = {formatValor(b)}: cada {unidadTiempo}, la desviación esperada
          respecto de μ se multiplica por {formatValor(b)}. Si hoy el spread estuviera 2·σ_eq ={' '}
          {formatValor(desvio2)} por encima de μ
          {esLog ? ` (${aproxPorcentaje(desvio2, true)})` : ''}, dentro de{' '}
          {formatDias(ou.half_life, { unidad: unidadTiempo })} se esperaría que la desviación fuera
          la mitad ({formatValor(desvio2 / 2)}), y al cabo de dos vidas medias, la cuarta parte. Es
          un valor esperado: el ruido σ hace que cada trayectoria sea distinta.
        </p>
      </Aviso>

      {fuera === null ? (
        <p className="text-sm text-tinta-suave" data-testid="vida-media-en-rango">
          La vida media está dentro del rango operable de la configuración (entre{' '}
          {formatDias(vidaMediaMin, { unidad: unidadTiempo, decimales: 0 })} y{' '}
          {formatDias(vidaMediaMax, { unidad: unidadTiempo, decimales: 0 })}). Es solo un filtro de
          operabilidad: no dice nada sobre los resultados que tendría una estrategia.
        </p>
      ) : (
        <Aviso
          tono="advertencia"
          titulo={
            fuera === 'larga'
              ? `Vida media mayor que ${formatNumber(vidaMediaMax, { decimales: 0 })} días: reversión demasiado lenta`
              : `Vida media menor que ${formatNumber(vidaMediaMin, { decimales: 0 })} día: reversión demasiado rápida para datos diarios`
          }
        >
          <div data-testid="aviso-vida-media" className="space-y-1">
            {mensajesVidaMedia.length > 0 ? (
              mensajesVidaMedia.map((m) => <p key={m}>{m}</p>)
            ) : (
              <p>
                {fuera === 'larga'
                  ? 'Con una reversión tan lenta, una posición podría quedar abierta durante meses: el par se descarta para operar.'
                  : 'Una vida media de menos de un día no se puede aprovechar ni estimar con fiabilidad con precios de cierre diarios: el par se descarta para operar.'}
              </p>
            )}
          </div>
        </Aviso>
      )}
      <p className="text-xs text-tinta-suave">
        μ es la referencia estadística del modelo estimada en la formación, no un valor justo ni un
        objetivo de precio. Con pocos años de formación, λ (y con ella la vida media) se estima con
        bastante ruido: mira su estabilidad por ventanas en la sección 8.
      </p>
    </Seccion>
  );
}
