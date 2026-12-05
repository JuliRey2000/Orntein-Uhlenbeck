import type { BacktestSegmentOut, ReplayOut } from '@/api';
import {
  Aviso,
  BannerIlustrativo,
  Boton,
  Dato,
  EstadoPar,
  EtiquetaSintetico,
  ListaAvisos,
  ListaDatos,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { ETIQUETAS_ORIGEN, ETIQUETAS_SEGMENTO } from '@/lib/estados';
import {
  formatEntero,
  formatMoneda,
  formatNumber,
  formatPorcentaje,
  formatRangoFechas,
} from '@/lib/format';
import { irAPestana } from '@/lib/pestanas';
import { selectAyudaMetrica, useLab } from '@/store';

import { configSintetica, hashCorto, monedaConfig, segmentosOrdenados } from './archivos';
import { AYUDAS_EXPORTACION } from './textos';

/** Resumen de una reproducción: estado del par, segmentos y marca de la prueba. */
export function ResumenReproduccion({
  datos,
  archivo,
  cargado,
  onCargar,
}: {
  datos: ReplayOut;
  archivo: string;
  cargado: boolean;
  onCargar: () => void;
}) {
  const { analysis: analisisOut, backtest } = datos;
  const config = analisisOut.config;
  const analisis = analisisOut.analysis;
  const sintetico = analisisOut.synthetic === true || configSintetica(config);
  const moneda = monedaConfig(config);
  const segmentos = segmentosOrdenados(backtest);
  const convenciones = [
    ...new Set(segmentos.flatMap((s) => (s.metrics ? [s.metrics.sharpe_convention] : []))),
  ];
  const ayudaPnl = useLab(selectAyudaMetrica('net_pnl'));
  const ayudaSharpe = useLab(selectAyudaMetrica('sharpe'));
  const ayudaDd = useLab(selectAyudaMetrica('max_drawdown'));
  const ayudaOps = useLab(selectAyudaMetrica('n_trades'));

  const prueba = !datos.test_included
    ? 'No incluida'
    : datos.test_contaminated
      ? 'Incluida (registrada en un estudio), CONTAMINADA'
      : 'Incluida (registrada en un estudio), no contaminada';

  return (
    <Tarjeta
      titulo={
        <>
          Reproducción de {archivo} {sintetico && <EtiquetaSintetico />}
        </>
      }
    >
      <div className="space-y-4 text-sm" data-testid="resumen-reproduccion">
        <p role="status" className="text-evidencia">
          <span aria-hidden="true">✅</span> Reproducido con las instantáneas de la caché local, sin
          descargar nada.
        </p>
        <ListaDatos>
          <Dato etiqueta="Par" valor={`${backtest.symbol_a} / ${backtest.symbol_b}`} />
          <Dato
            etiqueta="Tipo de datos"
            valor={ETIQUETAS_ORIGEN[analisisOut.data_origin]}
            ayuda={AYUDAS_EXPORTACION.tipoDatos}
          />
          <Dato etiqueta="Estado del par" valor={<EstadoPar estado={analisis.status} compacto />} />
          <Dato
            etiqueta="Hash"
            valor={
              <span className="font-mono text-sm" title={config.config_hash ?? ''}>
                {hashCorto(config.config_hash)}
              </span>
            }
            ayuda={AYUDAS_EXPORTACION.hash}
          />
          <Dato
            etiqueta="Periodo de prueba"
            valor={prueba}
            ayuda={AYUDAS_EXPORTACION.pruebaEstudio}
          />
        </ListaDatos>

        {datos.test_included && datos.test_contamination_note && (
          <Aviso
            tono={datos.test_contaminated ? 'advertencia' : 'info'}
            titulo="Registro del estudio"
          >
            {datos.test_contamination_note}
          </Aviso>
        )}
        {backtest.illustrative_only && (
          <BannerIlustrativo
            banner={backtest.illustrative_banner}
            motivos={backtest.illustrative_reasons}
          />
        )}
        {backtest.blocked_reason && (
          <Aviso tono="error" titulo="Simulación bloqueada">
            {backtest.blocked_reason}
          </Aviso>
        )}

        {segmentos.length > 0 && (
          <TablaDatos<BacktestSegmentOut>
            titulo={
              sintetico ? 'Segmentos reproducidos (datos SINTÉTICOS)' : 'Segmentos reproducidos'
            }
            filas={segmentos}
            claveFila={(s) => s.segment}
            columnas={[
              {
                clave: 'segmento',
                titulo: 'Segmento',
                valor: (s) => (
                  <span>
                    {ETIQUETAS_SEGMENTO[s.segment]}
                    {s.in_sample && <span className="text-tinta-suave"> (dentro de muestra)</span>}
                  </span>
                ),
              },
              {
                clave: 'fechas',
                titulo: 'Fechas',
                valor: (s) => formatRangoFechas(s.start, s.end),
              },
              {
                clave: 'ops',
                titulo: 'Operaciones',
                numerica: true,
                ayuda: ayudaOps,
                valor: (s) => (s.metrics ? formatEntero(s.metrics.n_trades) : '—'),
              },
              {
                clave: 'pnl',
                titulo: 'PnL neto',
                numerica: true,
                ayuda: ayudaPnl,
                valor: (s) =>
                  s.metrics ? formatMoneda(s.metrics.net_pnl, moneda, { signo: true }) : '—',
              },
              {
                clave: 'sharpe',
                titulo: 'Sharpe',
                numerica: true,
                ayuda: ayudaSharpe,
                valor: (s) => (s.metrics ? formatNumber(s.metrics.sharpe, 2) : '—'),
              },
              {
                clave: 'dd',
                titulo: 'Máx. drawdown',
                numerica: true,
                ayuda: ayudaDd,
                valor: (s) => (s.metrics ? formatPorcentaje(s.metrics.max_drawdown) : '—'),
              },
              {
                clave: 'nota',
                titulo: 'Nota',
                valor: (s) => s.error ?? (s.warnings?.length ? s.warnings.join(' ') : ''),
                className: 'min-w-[12rem]',
              },
            ]}
          />
        )}
        {convenciones.length > 0 && (
          <p className="text-xs text-tinta-suave">
            Convención del Sharpe: {convenciones.join(' · ')}
          </p>
        )}
        <ListaAvisos avisos={backtest.analysis_warnings} titulo="Avisos del análisis" />

        <div className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          <Boton variante="secundario" onClick={onCargar} disabled={cargado}>
            Cargar esta configuración como par actual
          </Boton>
          {cargado ? (
            <span role="status" className="text-tinta-suave">
              Cargada y analizándose: revisa el resultado en{' '}
              <button
                type="button"
                className="text-acento underline"
                onClick={() => irAPestana('cointegracion')}
              >
                3. Cointegración y ranking
              </button>
              .
            </span>
          ) : (
            <span className="text-tinta-suave">
              Sustituye el par actual por el del archivo (mismas instantáneas y parámetros) para
              verlo en las demás pestañas.
            </span>
          )}
        </div>
      </div>
    </Tarjeta>
  );
}
