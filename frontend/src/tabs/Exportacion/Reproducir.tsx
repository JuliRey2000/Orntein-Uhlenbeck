import { useId, useRef, useState } from 'react';

import { api, guardarDescarga, type ReplayOut } from '@/api';
import {
  Boton,
  Cargando,
  Casilla,
  DialogoConfirmacion,
  InfoTooltip,
  MensajeError,
  Tarjeta,
} from '@/components';
import { useLab } from '@/store';

import { ERRORES_REPRODUCCION, formatTamano } from './archivos';
import { ResumenReproduccion } from './ResumenReproduccion';
import { AYUDAS_EXPORTACION } from './textos';
import { useAccion } from './useAccion';

/**
 * Reproducir un run_config.json subido: el análisis y el backtest en pantalla
 * (/api/runs/replay/json) o el mismo ZIP byte a byte (/api/runs/replay). Solo con la caché.
 */
export function Reproducir() {
  const idEtiqueta = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [excelEs, setExcelEs] = useState(false);
  const [resultado, setResultado] = useState<{ datos: ReplayOut; archivo: string } | null>(null);
  const [zipListo, setZipListo] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const aplicarRunConfig = useLab((s) => s.aplicarRunConfig);
  const analizar = useLab((s) => s.analizar);
  const hayPar = useLab((s) => s.par.a !== null || s.par.b !== null);

  const json = useAccion((signal, f: File) => api.reproducirJson(f, { signal }));
  const zip = useAccion((signal, f: File, excel: boolean) => api.reproducir(f, excel, { signal }));
  const ocupado = json.cargando || zip.cargando;

  const elegir = (f: File | null) => {
    setArchivo(f);
    setResultado(null);
    setZipListo(null);
    setCargado(false);
    json.limpiarError();
    zip.limpiarError();
  };

  const verResumen = async () => {
    if (!archivo) return;
    setZipListo(null);
    setCargado(false);
    const r = await json.ejecutar(archivo);
    if (r) setResultado({ datos: r, archivo: archivo.name });
  };

  const descargarZip = async () => {
    if (!archivo) return;
    const d = await zip.ejecutar(archivo, excelEs);
    if (d) {
      guardarDescarga(d);
      setZipListo(`${d.nombre} (${formatTamano(d.blob.size)})`);
    }
  };

  const aplicarAhora = () => {
    setConfirmando(false);
    if (!resultado) return;
    aplicarRunConfig(resultado.datos.analysis.config);
    setCargado(true);
    void analizar();
  };

  const cargarComoParActual = () => {
    if (!resultado) return;
    // Sustituir el par descarta sus parámetros y resultados: se pide confirmación.
    if (hayPar) setConfirmando(true);
    else aplicarAhora();
  };

  return (
    <div className="space-y-4" data-testid="reproducir">
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Cómo funciona la reproducción">
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            <li>
              Usa <strong>solo la caché local</strong>: cada serie del archivo está fijada a una
              instantánea (snapshot_id) y se leen exactamente esos precios. El laboratorio{' '}
              <strong>nunca vuelve a descargar en silencio</strong>; si falta una instantánea, lo
              dice y no reproduce nada.
            </li>
            <li>
              Con la misma caché, el ZIP reproducido es <strong>idéntico byte a byte</strong> al
              original. Para reproducir en otro equipo, copia también la carpeta de datos.
            </li>
            <li>
              El archivo se verifica con su hash: si se editó después de exportarlo, se rechaza.
            </li>
            <li>
              El periodo de prueba solo se reproduce si un <strong>estudio</strong> de este servidor
              registró esa ejecución; la marca de prueba contaminada sale del registro del estudio,
              no del archivo. Sin ese registro, la prueba no se evalúa.
            </li>
          </ul>
        </Tarjeta>
        <Tarjeta titulo="Errores frecuentes">
          <dl className="space-y-2 text-sm">
            {ERRORES_REPRODUCCION.map((e) => (
              <div key={e.codigo}>
                <dt className="font-mono text-xs font-semibold break-all">{e.codigo}</dt>
                <dd className="text-tinta-suave">{e.explicacion}</dd>
              </div>
            ))}
          </dl>
        </Tarjeta>
      </div>

      <Tarjeta titulo="Reproducir un run_config.json">
        <div className="space-y-4 text-sm">
          <div className="space-y-2">
            <p id={idEtiqueta} className="flex items-center gap-1 font-medium">
              Archivo run_config.json
              <InfoTooltip texto={AYUDAS_EXPORTACION.archivoReproducir} etiqueta="Ayuda: archivo" />
            </p>
            {/* Entrada nativa oculta (su texto depende del idioma del navegador); se abre con el botón. */}
            <input
              ref={entrada}
              type="file"
              accept=".json,application/json"
              tabIndex={-1}
              aria-hidden="true"
              data-testid="entrada-run-config"
              onChange={(e) => elegir(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Boton
                variante="secundario"
                aria-describedby={idEtiqueta}
                disabled={ocupado}
                onClick={() => entrada.current?.click()}
              >
                {archivo ? 'Elegir otro archivo…' : 'Elegir archivo…'}
              </Boton>
              <span className="text-tinta-suave" role="status">
                {archivo ? (
                  <>
                    Elegido: <span className="font-mono break-all">{archivo.name}</span> (
                    {formatTamano(archivo.size)})
                  </>
                ) : (
                  'Ningún archivo elegido'
                )}
              </span>
            </div>
          </div>
          <Casilla
            etiqueta="CSV para Excel en español (solo para el ZIP)"
            marcada={excelEs}
            onCambio={setExcelEs}
            ayuda={AYUDAS_EXPORTACION.excelEs}
          />
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="primario"
              disabled={!archivo || ocupado}
              cargando={json.cargando}
              onClick={() => void verResumen()}
            >
              Reproducir y ver el resumen
            </Boton>
            <Boton
              variante="secundario"
              disabled={!archivo || ocupado}
              cargando={zip.cargando}
              onClick={() => void descargarZip()}
            >
              Reproducir y descargar el ZIP
            </Boton>
            {archivo && (
              <Boton
                variante="sutil"
                disabled={ocupado}
                onClick={() => {
                  if (entrada.current) entrada.current.value = '';
                  elegir(null);
                }}
              >
                Quitar el archivo
              </Boton>
            )}
          </div>
          {!archivo && (
            <p className="text-tinta-suave">
              Elige el run_config.json de un ZIP exportado (o el que guardaste arriba) para
              reproducir su análisis.
            </p>
          )}
          {json.cargando && <Cargando texto="Reproduciendo el análisis con la caché…" />}
          {zip.cargando && <Cargando texto="Reproduciendo y preparando el ZIP…" />}
          <MensajeError
            error={json.error}
            titulo="No se pudo reproducir el archivo"
            onCerrar={json.limpiarError}
          />
          <MensajeError
            error={zip.error}
            titulo="No se pudo reproducir el ZIP"
            onCerrar={zip.limpiarError}
          />
          {zipListo && !zip.cargando && (
            <p role="status" className="text-evidencia" data-testid="zip-reproducido">
              <span aria-hidden="true">✅</span> ZIP reproducido y descargado: {zipListo}.
            </p>
          )}
        </div>
      </Tarjeta>

      {resultado && (
        <ResumenReproduccion
          datos={resultado.datos}
          archivo={resultado.archivo}
          cargado={cargado}
          onCargar={cargarComoParActual}
        />
      )}
      {confirmando && (
        <DialogoConfirmacion
          titulo="¿Sustituir el par actual?"
          textoConfirmar="Cargar la configuración"
          onConfirmar={aplicarAhora}
          onCancelar={() => setConfirmando(false)}
          testId="confirmar-cargar-configuracion"
        >
          <p>
            Cargar esta configuración sustituye el par actual, sus parámetros y sus resultados por
            los del archivo.
          </p>
          <p>Los datos de la caché no se modifican.</p>
        </DialogoConfirmacion>
      )}
    </div>
  );
}
