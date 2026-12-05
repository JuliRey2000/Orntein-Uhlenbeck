/**
 * Resumen de la configuración FIJADA que devuelve /api/pairs/analyze (`analisis.config`):
 * instantáneas, fechas de corte congeladas, semillas, parámetros efectivos, versión del
 * código y hash. Es la que se exporta y se reproduce (sección 15).
 */
import type { RunConfig, SeriesRef } from '@/api';
import { Dato, ListaDatos, TablaDatos } from '@/components';
import {
  ETIQUETAS_DIRECCION,
  ETIQUETAS_ORIGEN,
  ETIQUETAS_TIPO_SPREAD,
  etiquetaProveedor,
} from '@/lib/estados';
import {
  formatEntero,
  formatNumber,
  formatObservaciones,
  formatPorcentaje,
  formatRangoFechas,
  SIN_DATO,
} from '@/lib/format';

import { nombreMetodoFdr } from './utilidades';

interface FilaSerie {
  clave: string;
  pierna: string;
  ref: SeriesRef;
}

export function ConfiguracionFijada({ config }: { config: RunConfig }) {
  const { pair, analysis, frozen_split: corte } = config;
  const filas: FilaSerie[] = [
    { clave: 'a', pierna: 'Serie A', ref: pair.a },
    { clave: 'b', pierna: 'Serie B', ref: pair.b },
    ...(pair.exec_a ? [{ clave: 'exec-a', pierna: 'Ejecutable de A', ref: pair.exec_a }] : []),
    ...(pair.exec_b ? [{ clave: 'exec-b', pierna: 'Ejecutable de B', ref: pair.exec_b }] : []),
  ];
  const semillas = Object.entries(config.seeds ?? {});
  const a = analysis;

  return (
    <div className="space-y-4" data-testid="configuracion-fijada">
      <p className="text-sm text-tinta-suave">
        Es la configuración exacta de este análisis: instantáneas de los datos, fechas de corte,
        semillas y parámetros. Reenviarla reproduce el mismo resultado; es la que se guarda en{' '}
        <code>run_config.json</code> al exportar (8. Exportación).
      </p>
      <ListaDatos>
        <Dato
          etiqueta="Origen de los datos"
          valor={config.data_origin ? ETIQUETAS_ORIGEN[config.data_origin] : SIN_DATO}
        />
        <Dato
          etiqueta="Incluye el periodo de prueba"
          valor={config.include_test ? 'Sí' : 'No'}
          ayuda="Fuera de un estudio la prueba nunca se ejecuta: se reserva para evaluarla una sola vez."
        />
        <Dato
          etiqueta="Versión del código"
          valor={<code className="text-xs break-all">{config.code_version ?? SIN_DATO}</code>}
        />
        <Dato
          etiqueta="Hash de la configuración"
          valor={<code className="text-xs break-all">{config.config_hash ?? SIN_DATO}</code>}
          ayuda="Huella SHA-256 de la configuración canónica: dos ejecuciones con el mismo hash usan los mismos datos y parámetros."
        />
      </ListaDatos>

      <TablaDatos
        titulo="Series fijadas a su instantánea"
        densa
        filas={filas}
        claveFila={(f) => f.clave}
        columnas={[
          { clave: 'pierna', titulo: 'Pierna', valor: (f) => f.pierna },
          { clave: 'simbolo', titulo: 'Símbolo', valor: (f) => f.ref.symbol },
          {
            clave: 'proveedor',
            titulo: 'Proveedor',
            valor: (f) => etiquetaProveedor(f.ref.provider),
          },
          {
            clave: 'rango',
            titulo: 'Rango pedido',
            valor: (f) => formatRangoFechas(f.ref.start, f.ref.end),
          },
          {
            clave: 'instantanea',
            titulo: 'Instantánea',
            valor: (f) => (
              <code className="text-xs break-all">{f.ref.snapshot_id ?? SIN_DATO}</code>
            ),
          },
        ]}
      />

      {corte && (
        <TablaDatos
          titulo="Fechas de corte congeladas"
          densa
          filas={[
            {
              clave: 'formacion',
              segmento: 'Formación',
              rango: formatRangoFechas(corte.train_start, corte.train_end),
              n: corte.n_train,
            },
            {
              clave: 'validacion',
              segmento: 'Validación',
              rango: formatRangoFechas(corte.validation_start, corte.validation_end),
              n: corte.n_validation,
            },
            {
              clave: 'prueba',
              segmento: 'Prueba (reservada: solo dentro de un estudio)',
              rango: formatRangoFechas(corte.test_start, corte.test_end),
              n: corte.n_test,
            },
          ]}
          claveFila={(f) => f.clave}
          columnas={[
            { clave: 'segmento', titulo: 'Segmento', valor: (f) => f.segmento },
            { clave: 'rango', titulo: 'Fechas', valor: (f) => f.rango },
            {
              clave: 'n',
              titulo: 'Observaciones',
              numerica: true,
              valor: (f) => formatEntero(f.n),
            },
          ]}
        />
      )}

      {a && (
        <ListaDatos>
          <Dato
            etiqueta="Tipo de spread"
            valor={a.spread_type ? ETIQUETAS_TIPO_SPREAD[a.spread_type] : SIN_DATO}
          />
          <Dato
            etiqueta="Nivel α"
            valor={formatNumber(a.alpha_level, { decimales: 4, minDecimales: 0 })}
          />
          <Dato
            etiqueta="Dirección"
            valor={a.direction ? ETIQUETAS_DIRECCION[a.direction] : 'Automática (menor p-value)'}
          />
          <Dato etiqueta="Corrección" valor={nombreMetodoFdr(a.fdr_method)} />
          <Dato etiqueta="Rezagos máximos" valor={formatEntero(a.maxlag)} />
          <Dato
            etiqueta="División"
            valor={`${formatPorcentaje(a.split?.train, 0)} / ${formatPorcentaje(a.split?.validation, 0)} / ${formatPorcentaje(a.split?.test, 0)}`}
          />
          <Dato etiqueta="Mínimo en formación" valor={formatObservaciones(a.min_train_obs)} />
          <Dato
            etiqueta="Ventanas de estabilidad"
            valor={`${formatEntero(a.stability_window)} obs., paso ${formatEntero(a.stability_step)}`}
          />
          <Dato
            etiqueta="Máximo de ventanas fallidas"
            valor={formatPorcentaje(a.max_fail_frac, 0)}
          />
          <Dato
            etiqueta="Vida media operable"
            valor={`${formatNumber(a.half_life_min)} a ${formatNumber(a.half_life_max)} días`}
          />
        </ListaDatos>
      )}

      {semillas.length > 0 && (
        <p className="text-sm">
          <span className="font-medium">Semillas de los datos SINTÉTICOS: </span>
          {semillas.map(([s, v]) => `${s} = ${formatEntero(v)}`).join(' · ')}
        </p>
      )}
    </div>
  );
}
