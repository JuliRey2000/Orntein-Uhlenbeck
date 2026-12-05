/**
 * z-score del spread con los umbrales actuales de la estrategia (sección 11: «z-score con
 * umbrales»). Solo existe con un OU válido (sección 17): sin él no hay μ ni σ_eq.
 */
import { useMemo } from 'react';

import { esOUValido } from '@/api';
import { Aviso, EstadoVacio, Grafico, TablaDatos } from '@/components';
import { formatEntero, formatFecha, formatNumber, formatZ } from '@/lib/format';
import { COLORES, fusionarLayout, trazaLinea } from '@/lib/plotly';
import { selectAnalisisPar, selectParCompleto, useConfigEfectiva, useLab } from '@/store';

import { capasSegmentos, capasUmbrales, contarCruces, rangoZ } from './graficoZ';

interface FilaZ {
  fecha: string;
  z: number | null;
}

export function GraficoUmbrales() {
  const parCompleto = useLab(selectParCompleto);
  const analisis = useLab(selectAnalisisPar);
  const { strategy: e } = useConfigEfectiva();

  const zscore = analisis && esOUValido(analisis.ou) ? (analisis.zscore ?? null) : null;
  const split = analisis?.split ?? null;

  const datos = useMemo(
    () =>
      zscore
        ? [
            trazaLinea({
              x: zscore.dates,
              y: zscore.values,
              nombre: 'z-score (μ y σ_eq fijos de formación)',
              color: COLORES.spread,
              ancho: 1.5,
              formatoY: '+,.2f',
            }),
          ]
        : [],
    [zscore],
  );
  const layout = useMemo(() => {
    const u = capasUmbrales(e);
    const s = capasSegmentos(split);
    return fusionarLayout(
      { shapes: s.shapes, annotations: s.annotations },
      { shapes: u.shapes, annotations: u.annotations, showlegend: false },
      { yaxis: { range: rangoZ(zscore?.values ?? [], e), autorange: false } },
    );
  }, [e, split, zscore]);
  const filas = useMemo<FilaZ[]>(
    () => (zscore ? zscore.dates.map((fecha, i) => ({ fecha, z: zscore.values[i] ?? null })) : []),
    [zscore],
  );

  if (!parCompleto || !analisis) {
    return (
      <EstadoVacio titulo="Todavía no hay un z-score que mostrar">
        {parCompleto
          ? 'Analiza el par (arriba) para ver su z-score con los umbrales.'
          : 'Primero elige un par en «1. Universo y datos» y analízalo.'}
      </EstadoVacio>
    );
  }
  if (!zscore) {
    return (
      <Aviso tono="advertencia" titulo="Sin OU válido no hay z-score">
        El ajuste OU de la formación no es válido, así que no hay μ ni σ_eq y no se puede calcular z
        ni dibujar umbrales (tampoco vida media ni bandas). Revisa el motivo en «4. Spread y modelo
        OU» o en el panel «¿Por qué se descartó este par?».
      </Aviso>
    );
  }

  const formacion = split
    ? filas.filter((f) => f.fecha >= split.train_start && f.fecha <= split.train_end)
    : filas;
  const cruces = contarCruces(
    formacion.map((f) => f.z),
    e.entry_z,
  );

  return (
    <div className="space-y-3">
      {e.zscore_mode === 'movil' && (
        <Aviso tono="advertencia" titulo="Elegiste el z móvil (solo comparación pedagógica)">
          El backtest usará el z móvil con una ventana de {formatEntero(e.rolling_window)}{' '}
          observaciones. Este gráfico muestra el z del modelo (μ y σ_eq fijos de formación), que es
          el que define la estrategia.
        </Aviso>
      )}
      <Grafico
        titulo="z-score del spread y umbrales de la estrategia"
        descripcion={`z-score diario del spread con μ y σ_eq fijos de formación, hasta el final de la validación (${formatFecha(analisis.chart_end)}). Líneas: entrada ±${formatNumber(e.entry_z)}, salida ±${formatNumber(e.exit_z)} y stop ±${formatNumber(e.stop_z)}. El periodo de prueba está reservado y no se dibuja.`}
        datos={datos}
        layout={layout}
        alto={380}
        tituloY="z (desviaciones σ_eq)"
        tabla={
          <TablaDatos
            titulo="z-score diario"
            filas={filas}
            claveFila={(f) => f.fecha}
            maxFilas={20}
            densa
            columnas={[
              { clave: 'fecha', titulo: 'Fecha', valor: (f) => formatFecha(f.fecha) },
              { clave: 'z', titulo: 'z', numerica: true, valor: (f) => formatZ(f.z) },
            ]}
          />
        }
      />
      <p className="text-sm text-tinta-suave" data-testid="cruces-formacion">
        En la formación ({formatEntero(cruces.total)} cierres), z estuvo por encima de +
        {formatNumber(e.entry_z)} en {formatEntero(cruces.porEncima)} cierres y por debajo de −
        {formatNumber(e.entry_z)} en {formatEntero(cruces.porDebajo)}. No todos son entradas: con
        una posición abierta, en enfriamiento o bloqueado por el rearme no se entra.{' '}
        {analisis.chart_note}
      </p>
    </div>
  );
}
