/**
 * Parámetros editables del análisis (tipo de spread, nivel, dirección, corrección, rezagos,
 * división 60/20/20 y ventanas de estabilidad), con su explicación. Cada cambio llama a
 * `setAnalisis` con solo ese campo: el store borra el análisis anterior (no se mezclan
 * configuraciones) y la API valida la coherencia (decisión E12).
 */
import { useState } from 'react';

import type { Direction, SpreadType } from '@/api';
import {
  Aviso,
  Boton,
  CampoNumero,
  Seccion,
  Selector,
  Tarjeta,
  type OpcionSelector,
} from '@/components';
import { cx } from '@/lib/cx';
import { formatPorcentaje } from '@/lib/format';
import {
  DEFECTOS_ANALISIS,
  useConfigEfectiva,
  useLab,
  useShallow,
  type AnalisisEfectivo,
} from '@/store';

import { AYUDAS_PARAMETROS } from './textos';
import { minimoFormacion, minimoVentana } from './utilidades';

type ClaveNumerica =
  | 'alpha_level'
  | 'maxlag'
  | 'min_train_obs'
  | 'stability_window'
  | 'stability_step'
  | 'max_fail_frac';

export function ParametrosAnalisis() {
  const { analysis } = useConfigEfectiva();
  const { setAnalisis, restablecer, hayCambios, simboloA, simboloB } = useLab(
    useShallow((s) => ({
      setAnalisis: s.setAnalisis,
      restablecer: s.restablecerConfig,
      hayCambios: Object.keys(s.config.analysis).length > 0,
      simboloA: s.par.a?.symbol ?? 'A',
      simboloB: s.par.b?.symbol ?? 'B',
    })),
  );

  /** Guarda un valor; si coincide con el de por defecto, vuelve al de por defecto. */
  function cambiar<K extends ClaveNumerica>(clave: K, valor: AnalisisEfectivo[K] | null) {
    if (valor === null) return;
    const cambios: Partial<AnalisisEfectivo> = {};
    cambios[clave] = valor === DEFECTOS_ANALISIS[clave] ? undefined : valor;
    setAnalisis(cambios);
  }

  const opcionesSpread: OpcionSelector<SpreadType>[] = [
    { valor: 'log', etiqueta: 'Logarítmico' },
    { valor: 'precio', etiqueta: 'En precios' },
  ];
  const opcionesDireccion: OpcionSelector<'auto' | Direction>[] = [
    { valor: 'auto', etiqueta: 'Automática' },
    { valor: 'a_sobre_b', etiqueta: `${simboloA} sobre ${simboloB}` },
    { valor: 'b_sobre_a', etiqueta: `${simboloB} sobre ${simboloA}` },
  ];
  const opcionesFdr: OpcionSelector<'bh' | 'by'>[] = [
    { valor: 'bh', etiqueta: 'Benjamini–Hochberg' },
    { valor: 'by', etiqueta: 'Benjamini–Yekutieli' },
  ];

  return (
    <Seccion
      id="coint-parametros"
      titulo="Parámetros del análisis"
      descripcion={
        <p>
          Puedes cambiar cómo se construye y se prueba el spread. Cada cambio borra el análisis
          actual (y el backtest) para no mezclar configuraciones: vuelve a pulsar «Analizar el par».
          Cuidado: cambiar parámetros hasta que un par «pase» es una forma de sobreajuste y la
          evidencia pierde valor.
        </p>
      }
      acciones={
        <Boton
          variante="sutil"
          tamano="sm"
          disabled={!hayCambios}
          onClick={() => restablecer('analysis')}
        >
          Restablecer valores por defecto
        </Boton>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2 *:min-w-0">
        <Tarjeta titulo="Spread y pruebas">
          <div className="grid gap-3 sm:grid-cols-2 *:min-w-0">
            <Selector
              etiqueta="Tipo de spread"
              valor={analysis.spread_type}
              opciones={opcionesSpread}
              ayuda={AYUDAS_PARAMETROS.spread_type}
              onCambio={(v) =>
                setAnalisis({ spread_type: v === DEFECTOS_ANALISIS.spread_type ? undefined : v })
              }
            />
            <CampoNumero
              etiqueta="Nivel de significancia α"
              valor={analysis.alpha_level}
              min={0.0001}
              max={0.5}
              decimales={4}
              ayuda={AYUDAS_PARAMETROS.alpha_level}
              onCambio={(v) => cambiar('alpha_level', v)}
            />
            <Selector
              etiqueta="Dirección de Engle–Granger"
              valor={analysis.direction ?? 'auto'}
              opciones={opcionesDireccion}
              ayuda={AYUDAS_PARAMETROS.direction}
              onCambio={(v) => setAnalisis({ direction: v === 'auto' ? undefined : v })}
            />
            <Selector
              etiqueta="Corrección por pruebas múltiples"
              valor={analysis.fdr_method === 'by' ? 'by' : 'bh'}
              opciones={opcionesFdr}
              ayuda={AYUDAS_PARAMETROS.fdr_method}
              onCambio={(v) => setAnalisis({ fdr_method: v === 'bh' ? undefined : v })}
            />
            <CampoNumero
              etiqueta="Rezagos máximos (AIC)"
              valor={analysis.maxlag}
              entero
              min={0}
              max={30}
              ayuda={AYUDAS_PARAMETROS.maxlag}
              onCambio={(v) => cambiar('maxlag', v)}
            />
            <CampoNumero
              etiqueta="Mínimo de observaciones en formación"
              valor={analysis.min_train_obs}
              entero
              min={minimoFormacion(analysis.maxlag)}
              ayuda={AYUDAS_PARAMETROS.min_train_obs}
              onCambio={(v) => cambiar('min_train_obs', v)}
            />
          </div>
        </Tarjeta>

        <Tarjeta titulo="Estabilidad entre ventanas">
          <div className="grid gap-3 sm:grid-cols-2 *:min-w-0">
            <CampoNumero
              etiqueta="Tamaño de la ventana"
              unidad="obs."
              valor={analysis.stability_window}
              entero
              min={minimoVentana(analysis.maxlag)}
              ayuda={AYUDAS_PARAMETROS.stability_window}
              onCambio={(v) => cambiar('stability_window', v)}
            />
            <CampoNumero
              etiqueta="Paso entre ventanas"
              unidad="obs."
              valor={analysis.stability_step}
              entero
              min={1}
              ayuda={AYUDAS_PARAMETROS.stability_step}
              onCambio={(v) => cambiar('stability_step', v)}
            />
            <CampoNumero
              etiqueta="Máximo de ventanas fallidas"
              unidad="%"
              valor={analysis.max_fail_frac * 100}
              min={0}
              max={100}
              decimales={1}
              ayuda={AYUDAS_PARAMETROS.max_fail_frac}
              onCambio={(v) => cambiar('max_fail_frac', v === null ? null : v / 100)}
            />
          </div>
          <p className="mt-3 text-xs text-tinta-suave">
            Con {analysis.maxlag} rezagos máximos, la ventana debe tener al menos{' '}
            {minimoVentana(analysis.maxlag)} observaciones (lo mínimo que exige Engle–Granger más un
            margen de 30) y la formación al menos {minimoFormacion(analysis.maxlag)}.
          </p>
        </Tarjeta>
      </div>

      <DivisionMuestra
        train={analysis.split.train ?? DEFECTOS_ANALISIS.split.train ?? 0.6}
        validation={analysis.split.validation ?? DEFECTOS_ANALISIS.split.validation ?? 0.2}
        test={analysis.split.test ?? DEFECTOS_ANALISIS.split.test ?? 0.2}
        onAplicar={(split) => {
          const d = DEFECTOS_ANALISIS.split;
          const porDefecto =
            split.train === d.train && split.validation === d.validation && split.test === d.test;
          setAnalisis({ split: porDefecto ? undefined : split });
        }}
      />
    </Seccion>
  );
}

interface Division {
  train: number;
  validation: number;
  test: number;
}

/** Redondea una fracción a 4 decimales (evita 0,6000000001 al pasar de % a fracción). */
function fraccion(porcentaje: number): number {
  return Math.round(porcentaje * 100) / 10000;
}

/**
 * Edición de la división cronológica: las tres partes se editan juntas (en %) y se aplican
 * con un botón, porque deben sumar 100 % (la API lo exige; decisión de la sección 8.1).
 */
function DivisionMuestra({
  train,
  validation,
  test,
  onAplicar,
}: Division & { onAplicar: (d: Division) => void }) {
  const actual = { train: train * 100, validation: validation * 100, test: test * 100 };
  const [borrador, setBorrador] = useState<typeof actual | null>(null);
  const v = borrador ?? actual;
  const suma = v.train + v.validation + v.test;
  const sumaOk = Math.abs(suma - 100) < 1e-6;
  const formacionOk = v.train > 0 && v.train < 100;
  const cambiado =
    borrador !== null &&
    (borrador.train !== actual.train ||
      borrador.validation !== actual.validation ||
      borrador.test !== actual.test);

  function editar(clave: keyof typeof actual, valor: number | null) {
    if (valor === null) return;
    setBorrador({ ...v, [clave]: valor });
  }

  const partes = [
    { clave: 'train', texto: 'Formación', valor: v.train, clase: 'bg-borde-suave' },
    { clave: 'validation', texto: 'Validación', valor: v.validation, clase: 'bg-acento-suave' },
    { clave: 'test', texto: 'Prueba (reservada)', valor: v.test, clase: 'bg-advertencia-fondo' },
  ] as const;

  return (
    <Tarjeta titulo="División de la muestra" ayuda={AYUDAS_PARAMETROS.split}>
      <p className="mb-3 text-sm text-tinta-suave">
        Las fechas se ordenan y se cortan en tres tramos consecutivos. En la{' '}
        <strong>formación</strong> se eligen el par, α, β y el OU; en la <strong>validación</strong>{' '}
        se revisan los umbrales de la estrategia; la <strong>prueba</strong> queda reservada y solo
        se evalúa una vez, dentro de un estudio. Nada de la validación ni de la prueba se usa para
        estimar.
      </p>
      <div
        className="mb-3 flex h-6 w-full overflow-hidden rounded border border-borde text-[0.7rem] font-semibold"
        aria-hidden="true"
      >
        {partes.map((p) =>
          p.valor > 0 ? (
            <div
              key={p.clave}
              className={cx('flex items-center justify-center truncate px-1', p.clase)}
              style={{ width: `${Math.max(0, Math.min(100, p.valor))}%` }}
            >
              {p.texto} {formatPorcentaje(p.valor / 100, 0)}
            </div>
          ) : null,
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 *:min-w-0">
        <CampoNumero
          etiqueta="Formación"
          unidad="%"
          valor={v.train}
          min={1}
          max={99}
          decimales={2}
          onCambio={(n) => editar('train', n)}
        />
        <CampoNumero
          etiqueta="Validación"
          unidad="%"
          valor={v.validation}
          min={0}
          max={98}
          decimales={2}
          onCambio={(n) => editar('validation', n)}
        />
        <CampoNumero
          etiqueta="Prueba (reservada)"
          unidad="%"
          valor={v.test}
          min={0}
          max={98}
          decimales={2}
          onCambio={(n) => editar('test', n)}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Boton
          variante="secundario"
          tamano="sm"
          disabled={!cambiado || !sumaOk || !formacionOk}
          onClick={() => {
            onAplicar({
              train: fraccion(v.train),
              validation: fraccion(v.validation),
              test: fraccion(v.test),
            });
            setBorrador(null);
          }}
        >
          Aplicar la división
        </Boton>
        {cambiado && (
          <Boton variante="sutil" tamano="sm" onClick={() => setBorrador(null)}>
            Descartar cambios
          </Boton>
        )}
        <span
          className={cx('text-sm', sumaOk ? 'text-tinta-suave' : 'font-semibold text-bloqueo')}
          role={sumaOk ? undefined : 'alert'}
        >
          Suma: {formatPorcentaje(suma / 100, 2)}
          {!sumaOk && ' — las tres partes deben sumar 100 %.'}
        </span>
      </div>
      {v.test === 0 && (
        <Aviso tono="advertencia" className="mt-3">
          Sin periodo de prueba no podrás evaluar la configuración final fuera de la muestra.
        </Aviso>
      )}
    </Tarjeta>
  );
}
