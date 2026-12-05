import {
  Aviso,
  Boton,
  CampoNumero,
  Dato,
  Formula,
  ListaDatos,
  Selector,
  Tarjeta,
} from '@/components';
import { formatDias, formatNumber, formatZ } from '@/lib/format';

import {
  EJEMPLOS,
  ejemploActivo,
  LIMITES,
  teoriaOU,
  veredictoVidaMedia,
  type ParametrosSimulacion,
} from './modelo';
import { AYUDAS_PARAMETROS, TEXTO_VEREDICTO } from './textos';

export function FormularioOU({
  parametros,
  onCambio,
  onSimular,
  onRestablecer,
  cargando,
  errores,
  vidaMediaMin,
  vidaMediaMax,
}: {
  parametros: ParametrosSimulacion;
  onCambio: (cambios: Partial<ParametrosSimulacion>) => void;
  onSimular: () => void;
  onRestablecer: () => void;
  cargando: boolean;
  /** Problemas de validación en español (vacío si se puede simular). */
  errores: readonly string[];
  /** Rango operable de la vida media en la configuración efectiva del análisis. */
  vidaMediaMin: number;
  vidaMediaMax: number;
}) {
  const p = parametros;
  const ejemplo = ejemploActivo(p);
  const valido = errores.length === 0;
  const teoria = valido ? teoriaOU(p) : null;
  const veredicto = teoria
    ? veredictoVidaMedia(teoria.vidaMedia, vidaMediaMin, vidaMediaMax)
    : null;
  const cambio = (clave: keyof ParametrosSimulacion) => (n: number | null) => {
    if (n !== null) onCambio({ [clave]: n });
  };

  return (
    <div className="space-y-4">
      <Tarjeta titulo="Parámetros del proceso">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSimular();
          }}
        >
          <Selector
            etiqueta="Ejemplos para comparar"
            valor={ejemplo?.id ?? ''}
            opciones={[
              { valor: '', etiqueta: 'Parámetros propios' },
              ...EJEMPLOS.map((e) => ({ valor: e.id, etiqueta: e.etiqueta })),
            ]}
            onCambio={(id) => {
              const elegido = EJEMPLOS.find((e) => e.id === id);
              if (elegido) onCambio(elegido.cambios);
            }}
            ayuda="Cargan valores de λ, σ, X₀ y horizonte que muestran casos distintos. No son datos de mercado."
            className="max-w-xl"
          />
          {ejemplo && <p className="text-sm text-tinta-suave">{ejemplo.leccion}</p>}

          <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <legend className="sr-only">Parámetros del OU</legend>
            <CampoNumero
              etiqueta="λ (velocidad de reversión)"
              unidad="1/día"
              valor={p.lam}
              onCambio={cambio('lam')}
              min={1e-9}
              ayuda={AYUDAS_PARAMETROS.lam}
            />
            <CampoNumero
              etiqueta="μ (referencia estadística)"
              valor={p.mu}
              onCambio={cambio('mu')}
              ayuda={AYUDAS_PARAMETROS.mu}
            />
            <CampoNumero
              etiqueta="σ (intensidad del ruido)"
              unidad="por √día"
              valor={p.sigma}
              onCambio={cambio('sigma')}
              min={1e-12}
              ayuda={AYUDAS_PARAMETROS.sigma}
            />
            <CampoNumero
              etiqueta="X₀ (valor inicial)"
              valor={p.x0}
              onCambio={cambio('x0')}
              ayuda={AYUDAS_PARAMETROS.x0}
            />
            <CampoNumero
              etiqueta="Horizonte"
              unidad="días de negociación"
              valor={p.horizonte}
              onCambio={cambio('horizonte')}
              entero
              min={1}
              max={LIMITES.horizonteMax}
              ayuda={AYUDAS_PARAMETROS.horizonte}
            />
            <CampoNumero
              etiqueta="Trayectorias simuladas"
              valor={p.trayectorias}
              onCambio={cambio('trayectorias')}
              entero
              min={1}
              max={LIMITES.trayectoriasMax}
              ayuda={AYUDAS_PARAMETROS.trayectorias}
            />
            <CampoNumero
              etiqueta="Trayectorias dibujadas"
              valor={p.dibujadas}
              onCambio={cambio('dibujadas')}
              entero
              min={0}
              max={LIMITES.dibujadasMax}
              ayuda={AYUDAS_PARAMETROS.dibujadas}
            />
            <CampoNumero
              etiqueta="Semilla"
              valor={p.semilla}
              onCambio={cambio('semilla')}
              entero
              min={0}
              ayuda={AYUDAS_PARAMETROS.semilla}
            />
          </fieldset>

          {errores.length > 0 && (
            <Aviso tono="advertencia" titulo="Revisa los parámetros">
              <ul className="list-disc space-y-1 pl-4">
                {errores.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </Aviso>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Boton type="submit" variante="primario" cargando={cargando} disabled={!valido}>
              Simular
            </Boton>
            <Boton variante="sutil" onClick={onRestablecer} disabled={cargando}>
              Restablecer valores iniciales
            </Boton>
            <span className="text-xs text-tinta-suave">
              Los cambios de cada campo se confirman al salir de él o con Intro.
            </span>
          </div>
        </form>
      </Tarjeta>

      {teoria && veredicto && (
        <Tarjeta titulo="Antes de simular: lo que dice la teoría con estos parámetros">
          <p className="mb-3 text-sm text-tinta-suave">
            Son fórmulas cerradas del OU con Δt = 1 día de negociación, no resultados de la
            simulación: <Formula tex="b = e^{-\lambda}" />,{' '}
            <Formula tex="\sigma_{eq} = \sigma/\sqrt{2\lambda}" /> y{' '}
            <Formula tex="\text{vida media} = \ln 2/\lambda" />.
          </p>
          <ListaDatos>
            <Dato
              etiqueta="b (AR(1) diario)"
              valor={formatNumber(teoria.b, { decimales: 4, minDecimales: 0 })}
              ayuda={AYUDAS_PARAMETROS.b}
            />
            <Dato
              etiqueta="σ_eq"
              valor={formatNumber(teoria.sigmaEq, { decimales: 4, minDecimales: 0 })}
              ayuda={AYUDAS_PARAMETROS.sigmaEq}
            />
            <Dato
              etiqueta="Vida media teórica"
              valor={formatDias(teoria.vidaMedia)}
              ayuda={AYUDAS_PARAMETROS.vidaMedia}
            />
            <Dato
              etiqueta="z inicial"
              valor={formatZ(teoria.zInicial)}
              ayuda={AYUDAS_PARAMETROS.zInicial}
            />
          </ListaDatos>
          <Aviso
            tono={veredicto === 'en_rango' ? 'info' : 'advertencia'}
            className="mt-3"
            titulo={`Vida media frente al rango operable del análisis (${formatNumber(vidaMediaMin)} a ${formatNumber(vidaMediaMax)} días)`}
          >
            <p>{TEXTO_VEREDICTO[veredicto]}</p>
          </Aviso>
        </Tarjeta>
      )}
    </div>
  );
}
