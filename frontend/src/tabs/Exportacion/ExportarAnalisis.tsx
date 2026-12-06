import { useState } from 'react';

import { api, guardarDescarga, guardarTexto, type RunConfig } from '@/api';
import {
  Aviso,
  Boton,
  Cargando,
  Casilla,
  Dato,
  EstadoPar,
  EstadoVacio,
  EtiquetaSintetico,
  InfoTooltip,
  ListaDatos,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { ETIQUETAS_ORIGEN, etiquetaProveedor } from '@/lib/estados';
import { formatEntero, formatRangoFechas } from '@/lib/format';
import { useAccion, useInforme } from '@/lib/useAccion';
import { selectParCompleto, useLab, useOperacion, useShallow } from '@/store';

import {
  configSintetica,
  formatTamano,
  hashCorto,
  instantaneas,
  tramosDivision,
  nombreRunConfig,
  textoRunConfig,
  type FilaInstantanea,
  type TramoDivision,
} from './archivos';
import { EnlacesInforme } from './EnlacesInforme';
import { AYUDAS_EXPORTACION } from './textos';

/** Exportación del análisis actual: ZIP, informe HTML y run_config.json de la configuración fijada. */
export function ExportarAnalisis() {
  const parCompleto = useLab(selectParCompleto);
  const { configFijada, analisisDesactualizado, analizar } = useLab(
    useShallow((s) => ({
      configFijada: s.configFijada,
      analisisDesactualizado: s.analisisDesactualizado,
      analizar: s.analizar,
    })),
  );
  const opAnalizar = useOperacion('analizar');

  if (!parCompleto) {
    return (
      <EstadoVacio
        titulo="Primero elige un par en 1. Universo y datos"
        pestana="universo"
        textoAccion="Ir a 1. Universo y datos"
      >
        Para exportar hace falta un par cargado y analizado. Elige dos series (o genera un par
        SINTÉTICO) y analízalo: el análisis fija la configuración que se exporta.
      </EstadoVacio>
    );
  }

  if (!configFijada) {
    return (
      <Tarjeta titulo="Todavía no hay una configuración fijada">
        <div className="space-y-3 text-sm">
          <p>
            Exportar exige una <strong>configuración fijada</strong>: la instantánea exacta de cada
            serie, las fechas de corte de formación, validación y prueba, los parámetros, las
            semillas y su hash. Se obtiene al analizar el par (o al ejecutar el backtest) con los
            parámetros actuales; así el ZIP describe exactamente lo que viste.
          </p>
          {analisisDesactualizado && (
            <Aviso tono="advertencia" titulo="Cambiaste la estrategia o los costes">
              El último análisis se hizo con otros parámetros. Vuelve a analizar para fijar la
              configuración actual.
            </Aviso>
          )}
          <MensajeError
            error={opAnalizar.error}
            titulo="No se pudo analizar el par"
            onReintentar={() => void analizar()}
          />
          {opAnalizar.cargando && <Cargando texto="Analizando el par…" />}
          <Boton variante="primario" cargando={opAnalizar.cargando} onClick={() => void analizar()}>
            Analizar y fijar la configuración
          </Boton>
        </div>
      </Tarjeta>
    );
  }

  return <ExportarConfig config={configFijada} />;
}

function ExportarConfig({ config }: { config: RunConfig }) {
  const proveedores = useLab((s) => s.proveedores);
  /** Nombre legible del proveedor («Generador SINTÉTICO», no «synthetic»). */
  const nombreProveedor = (n: string) =>
    proveedores.find((p) => p.name === n)?.label ?? etiquetaProveedor(n);
  const { analisis, backtest } = useLab(
    useShallow((s) => ({ analisis: s.analisis, backtest: s.backtest })),
  );
  const [excelEs, setExcelEs] = useState(false);
  const [ultimaDescarga, setUltimaDescarga] = useState<string | null>(null);
  const sintetico = configSintetica(config);
  const hash = config.config_hash ?? '';

  const zip = useAccion((signal, excel: boolean) => api.exportar(config, excel, { signal }));
  const informeApi = useAccion((signal) => api.informe(config, { signal }));
  const { informe, poner } = useInforme();
  const informeVigente = informe && informe.clave === hash ? informe : null;

  // Estado del par de ESTA configuración (análisis o backtest con el mismo hash).
  const estado =
    analisis && analisis.config.config_hash === config.config_hash
      ? analisis.analysis.status
      : backtest && backtest.config.config_hash === config.config_hash
        ? backtest.status
        : null;

  const split = config.frozen_split;
  const { pair } = config;
  const etiquetaPierna = (ref: typeof pair.a, exec: typeof pair.exec_a) =>
    exec ? `${ref.symbol} (opera ${exec.symbol})` : ref.symbol;

  const descargarZip = async () => {
    const d = await zip.ejecutar(excelEs);
    if (d) {
      guardarDescarga(d);
      setUltimaDescarga(`${d.nombre} (${formatTamano(d.blob.size)})`);
    }
  };

  const generarInforme = async () => {
    const d = await informeApi.ejecutar();
    if (d) poner(d, hash);
  };

  return (
    <div className="space-y-4" data-testid="exportar-analisis">
      <Tarjeta
        titulo={<>Configuración que se exporta {sintetico && <EtiquetaSintetico />}</>}
        ayuda={AYUDAS_EXPORTACION.configFijada}
      >
        <ListaDatos>
          <Dato
            etiqueta="Par"
            valor={`${etiquetaPierna(pair.a, pair.exec_a)} / ${etiquetaPierna(pair.b, pair.exec_b)}`}
          />
          <Dato
            etiqueta="Tipo de datos"
            valor={
              config.data_origin
                ? ETIQUETAS_ORIGEN[config.data_origin]
                : sintetico
                  ? ETIQUETAS_ORIGEN.SINTETICO
                  : ETIQUETAS_ORIGEN.HISTORICO
            }
            ayuda={AYUDAS_EXPORTACION.tipoDatos}
          />
          <Dato etiqueta="Estado del par" valor={<EstadoPar estado={estado} compacto />} />
          <Dato
            etiqueta="Hash de la configuración"
            valor={
              <span title={hash} className="font-mono text-sm">
                {hashCorto(hash)}
              </span>
            }
            ayuda={AYUDAS_EXPORTACION.hash}
          />
          <Dato
            etiqueta="Versión del código"
            valor={<span className="font-mono text-sm">{config.code_version ?? '—'}</span>}
            ayuda={AYUDAS_EXPORTACION.version}
          />
        </ListaDatos>
        {split && (
          <TablaDatos<TramoDivision>
            className="mt-4"
            titulo="División cronológica congelada (formación, validación y prueba)"
            densa
            filas={tramosDivision(split)}
            claveFila={(t) => t.clave}
            columnas={[
              {
                clave: 'tramo',
                titulo: 'Tramo',
                valor: (t) => (
                  <span className="inline-flex items-center gap-1">
                    {t.etiqueta}
                    <InfoTooltip
                      texto={AYUDAS_EXPORTACION[t.clave]}
                      etiqueta={`Ayuda: ${t.etiqueta}`}
                    />
                  </span>
                ),
              },
              {
                clave: 'fechas',
                titulo: 'Fechas',
                valor: (t) => formatRangoFechas(t.inicio, t.fin),
                className: 'whitespace-nowrap',
              },
              {
                clave: 'n',
                titulo: 'Observaciones',
                numerica: true,
                valor: (t) => formatEntero(t.n),
              },
              {
                clave: 'exporta',
                titulo: '¿Se exporta?',
                valor: (t) =>
                  t.seExporta ? 'Sí' : <strong>No: reservado, solo desde un estudio</strong>,
              },
            ]}
          />
        )}
        <TablaDatos<FilaInstantanea>
          className="mt-4"
          titulo="Instantáneas de datos que fija la configuración"
          densa
          filas={instantaneas(config)}
          claveFila={(f) => f.rol}
          columnas={[
            { clave: 'rol', titulo: 'Serie', valor: (f) => f.rol },
            { clave: 'simbolo', titulo: 'Símbolo', valor: (f) => f.simbolo },
            { clave: 'proveedor', titulo: 'Proveedor', valor: (f) => nombreProveedor(f.proveedor) },
            {
              clave: 'rango',
              titulo: 'Rango pedido',
              valor: (f) => formatRangoFechas(f.inicio, f.fin),
              className: 'whitespace-nowrap',
            },
            {
              clave: 'instantanea',
              titulo: 'Instantánea (snapshot_id)',
              ayuda: AYUDAS_EXPORTACION.instantanea,
              valor: (f) => (
                <span className="font-mono text-xs break-all" title={f.instantanea}>
                  {hashCorto(f.instantanea, 16)}
                </span>
              ),
            },
          ]}
        />
      </Tarjeta>

      <Tarjeta titulo="Descargar">
        <div className="space-y-4 text-sm">
          <Casilla
            etiqueta="CSV para Excel en español"
            marcada={excelEs}
            onCambio={setExcelEs}
            ayuda={AYUDAS_EXPORTACION.excelEs}
          />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2">
              <Boton
                variante="primario"
                cargando={zip.cargando}
                onClick={() => void descargarZip()}
              >
                Descargar el ZIP del análisis
              </Boton>
              <p className="text-tinta-suave">
                Los seis archivos de abajo{excelEs ? ', con los CSV para Excel en español' : ''}.
                Misma configuración y misma caché dan los mismos bytes.
              </p>
            </div>
            <div className="space-y-2">
              <Boton
                variante="secundario"
                cargando={informeApi.cargando}
                onClick={() => void generarInforme()}
              >
                Generar el informe HTML
              </Boton>
              <p className="text-tinta-suave">
                El mismo informe.html del ZIP, para abrirlo ahora en el navegador.
              </p>
            </div>
            <div className="space-y-2">
              <Boton
                variante="secundario"
                onClick={() => guardarTexto(textoRunConfig(config), nombreRunConfig(config))}
              >
                Guardar solo el run_config.json
              </Boton>
              <p className="text-tinta-suave">
                Basta para reproducir el análisis en «Reproducir» con la misma caché.
              </p>
            </div>
          </div>
          {zip.cargando && <Cargando texto="Preparando el ZIP…" />}
          {informeApi.cargando && <Cargando texto="Generando el informe…" />}
          <MensajeError
            error={zip.error}
            titulo="No se pudo exportar el ZIP"
            onReintentar={() => void descargarZip()}
            onCerrar={zip.limpiarError}
          />
          <MensajeError
            error={informeApi.error}
            titulo="No se pudo generar el informe"
            onReintentar={() => void generarInforme()}
            onCerrar={informeApi.limpiarError}
          />
          {ultimaDescarga && !zip.cargando && (
            <p role="status" data-testid="zip-descargado" className="text-evidencia">
              <span aria-hidden="true">✅</span> ZIP descargado: {ultimaDescarga}.
            </p>
          )}
          {informeVigente && (
            <EnlacesInforme informe={informeVigente} titulo="Informe listo" sintetico={sintetico} />
          )}
          <Aviso tono="info" titulo="El periodo de prueba nunca se exporta desde aquí">
            La exportación del análisis contiene solo formación y validación. La prueba se ejecuta
            una única vez dentro de un estudio, y solo el ZIP o el informe de ese estudio la
            incluyen (sección «Estudios guardados», más abajo).
          </Aviso>
        </div>
      </Tarjeta>
    </div>
  );
}
