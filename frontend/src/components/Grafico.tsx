import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Config, Data, Layout, PlotMouseEvent, PlotlyHTMLElement } from 'plotly.js-dist-min';

import { cx } from '@/lib/cx';
import {
  abreviarEtiquetasPeriodo,
  ANCHO_ETIQUETAS_CORTAS,
  cargarPlotly,
  configBase,
  configSintetica,
  fusionarLayout,
  layoutBase,
} from '@/lib/plotly';
import { selectEsSintetico, useLab } from '@/store';

export interface PropsGrafico {
  /** Trazas de Plotly (usa `trazaLinea` y `COLORES` de lib/plotly para el estilo común). */
  datos: Data[];
  /**
   * Capas de layout propias (líneas, sombreados, ejes…). Se fusionan sobre `layoutBase`
   * con `fusionarLayout`: `annotations` y `shapes` se concatenan.
   */
  layout?: Partial<Layout>;
  /** Cambios sobre `configBase` (sin logo ni enlaces externos). */
  config?: Partial<Config>;
  /** Alto en píxeles (el ancho se adapta al contenedor). */
  alto?: number;
  /** Título visible encima del gráfico. */
  titulo?: ReactNode;
  /**
   * Descripción en texto para lectores de pantalla (qué muestra y la conclusión principal).
   * Obligatoria: un gráfico nunca es la única forma de leer un dato.
   */
  descripcion: string;
  /** Marca de agua SINTÉTICO. Por defecto, la del par actual (`selectEsSintetico`). */
  sintetico?: boolean;
  /** Eje X de fechas (hover «x unified» con fecha ISO). Por defecto true. */
  ejeFechas?: boolean;
  tituloX?: string;
  tituloY?: string;
  /** Tabla equivalente (se muestra en un desplegable «Ver los datos en una tabla»). */
  tabla?: ReactNode;
  /** Mensaje si `datos` está vacío (no se dibuja el gráfico). */
  vacio?: string;
  /** Clic en un punto (p. ej. elegir un par en el mapa de calor). */
  onClic?: (evento: PlotMouseEvent) => void;
  className?: string;
}

/**
 * Gráfico Plotly responsivo con el estilo del laboratorio: separadores «,.», locale «es»,
 * sin logo ni enlaces, fechas ISO, marca de agua SINTÉTICO y redimensionado automático.
 *
 *   <Grafico
 *     titulo="Spread y bandas del OU"
 *     descripcion="Spread diario con μ y las bandas μ ± 1·σ_eq y μ ± 2·σ_eq."
 *     datos={[trazaLinea({ x: fechas, y: spread, nombre: 'Spread' })]}
 *     layout={{ shapes: [lineaHorizontal(mu)] }}
 *   />
 */
export function Grafico({
  datos,
  layout,
  config,
  alto = 360,
  titulo,
  descripcion,
  sintetico,
  ejeFechas = true,
  tituloX,
  tituloY,
  tabla,
  vacio = 'No hay datos para dibujar.',
  onClic,
  className,
}: PropsGrafico) {
  const sinteticoPar = useLab(selectEsSintetico);
  const esSintetico = sintetico ?? sinteticoPar;
  const idTitulo = useId();
  const idDescripcion = useId();
  const ref = useRef<HTMLDivElement>(null);
  const refClic = useRef(onClic);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  /** Gráfico estrecho (móvil): las etiquetas de los segmentos se abrevian. */
  const [estrecho, setEstrecho] = useState(false);
  /** Revisión de los datos: cambia en cada redibujado (ver el efecto de dibujo). */
  const revision = useRef(0);
  const hayDatos = datos.length > 0;

  useEffect(() => {
    refClic.current = onClic;
  }, [onClic]);

  const layoutFinal = useMemo(() => {
    const l = fusionarLayout(
      layoutBase({ ejeFechas, tituloX, tituloY, sintetico: esSintetico }),
      { height: alto },
      layout,
    );
    return estrecho ? abreviarEtiquetasPeriodo(l) : l;
  }, [ejeFechas, tituloX, tituloY, esSintetico, alto, layout, estrecho]);
  const configFinal = useMemo(() => configBase(config), [config]);

  // Dibuja o actualiza (Plotly.react solo cambia lo necesario).
  useEffect(() => {
    const div = ref.current;
    if (!div || !hayDatos) return;
    let vigente = true;
    cargarPlotly()
      .then(async (Plotly) => {
        if (!vigente) return;
        // Plotly escribe en el layout y en las trazas (rangos, uid): se le pasan copias
        // para que un objeto del componente padre no quede con rangos viejos.
        // `datarevision` nuevo en cada redibujado: sin él, cuando solo cambia el layout
        // (umbrales, sombreados) con los mismos arrays de datos, Plotly.react no recalcula
        // los datos y el autorange del eje Y caía al rango vacío por defecto ([-1, 4]).
        revision.current += 1;
        const capa = structuredClone(layoutFinal);
        capa.datarevision = revision.current;
        const el: PlotlyHTMLElement = await Plotly.react(
          div,
          datos.map((t) => ({ ...t })),
          capa,
          esSintetico ? configSintetica(Plotly, configFinal) : configFinal,
        );
        if (!vigente) return;
        if (!el.dataset.clicRegistrado) {
          el.dataset.clicRegistrado = '1';
          el.on('plotly_click', (e) => refClic.current?.(e));
        }
        setEstado('listo');
      })
      .catch((e: unknown) => {
        console.error('No se pudo dibujar el gráfico', e);
        if (vigente) setEstado('error');
      });
    return () => {
      vigente = false;
    };
  }, [datos, layoutFinal, configFinal, hayDatos, esSintetico]);

  // Redimensiona con el contenedor (panel lateral, cambio de ancho de ventana…).
  useEffect(() => {
    const div = ref.current;
    if (!div || typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(() => {
      setEstrecho(div.clientWidth > 0 && div.clientWidth < ANCHO_ETIQUETAS_CORTAS);
      if (div.dataset.clicRegistrado) {
        void cargarPlotly().then((Plotly) => Plotly.Plots.resize(div));
      }
    });
    observador.observe(div);
    return () => observador.disconnect();
  }, [hayDatos]);

  // Libera la memoria de Plotly al desmontar.
  useEffect(() => {
    const div = ref.current;
    return () => {
      if (div?.dataset.clicRegistrado) void cargarPlotly().then((Plotly) => Plotly.purge(div));
    };
  }, [hayDatos]);

  return (
    <figure
      data-testid="grafico"
      data-sintetico={esSintetico || undefined}
      aria-labelledby={titulo ? idTitulo : undefined}
      aria-describedby={idDescripcion}
      className={cx(
        'm-0 min-w-0 rounded-lg border bg-superficie p-3',
        esSintetico ? 'border-2 border-sintetico-borde' : 'border-borde',
        className,
      )}
    >
      {titulo && (
        <figcaption id={idTitulo} className="mb-1 text-sm font-semibold">
          {titulo}
        </figcaption>
      )}
      <p id={idDescripcion} className="sr-only">
        {descripcion}
        {esSintetico ? ' Datos SINTÉTICOS.' : ''}
      </p>
      {hayDatos ? (
        <div className="relative" style={{ minHeight: alto }}>
          <div ref={ref} className="w-full" style={{ height: alto }} />
          {estado === 'cargando' && (
            <div
              role="status"
              className="absolute inset-0 flex items-center justify-center text-sm text-tinta-suave"
            >
              Dibujando el gráfico…
            </div>
          )}
          {estado === 'error' && (
            <div
              role="alert"
              className="absolute inset-0 flex items-center justify-center text-sm text-bloqueo"
            >
              No se pudo dibujar el gráfico. Recarga la página e inténtalo de nuevo.
            </div>
          )}
        </div>
      ) : (
        <p
          className="flex items-center justify-center text-sm text-tinta-suave"
          style={{ minHeight: Math.min(alto, 160) }}
        >
          {vacio}
        </p>
      )}
      {tabla && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-acento">Ver los datos en una tabla</summary>
          <div className="mt-2">{tabla}</div>
        </details>
      )}
    </figure>
  );
}
