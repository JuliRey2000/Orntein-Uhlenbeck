/**
 * Cargar series de un proveedor (POST /api/data/load), con búsqueda de activos
 * (GET /api/assets/search) y ficha de metadatos (GET /api/assets/metadata). Un índice o
 * un futuro se carga tal cual: el proxy ejecutable SUGERIDO se muestra, pero nunca se
 * aplica sin que el usuario lo elija.
 */
import { useState, type FormEvent } from 'react';

import { api } from '@/api';
import type { AssetInfoOut, AssetMetadataOut } from '@/api/schema';
import {
  Aviso,
  Boton,
  Cargando,
  CampoTexto,
  Casilla,
  EtiquetaSintetico,
  MensajeError,
  Selector,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { ETIQUETAS_CLASE_ACTIVO } from '@/lib/estados';
import { useLab, useOperacion } from '@/store';

import {
  NotaFormulario,
  RangoFechas,
  SugerenciaSinRed,
  type Rango,
  type VistaDatos,
} from './Comunes';
import { usePeticion } from './usePeticion';
import { errorRango } from './utilidades';

type Pierna = 'a' | 'b';

function FichaMetadatos({
  meta,
  onPoner,
}: {
  meta: AssetMetadataOut;
  onPoner: (simbolo: string, pierna: Pierna) => void;
}) {
  const { asset, proxy } = meta;
  return (
    <Tarjeta
      titulo={
        <span className="flex flex-wrap items-center gap-2">
          Metadatos de <code className="font-mono">{asset.symbol}</code>
          {meta.synthetic && <EtiquetaSintetico tamano="sm" />}
        </span>
      }
    >
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2" data-testid="ficha-metadatos">
        <div>
          <dt className="text-xs text-tinta-suave">Nombre</dt>
          <dd>{asset.name}</dd>
        </div>
        <div>
          <dt className="text-xs text-tinta-suave">Clase de activo</dt>
          <dd>{ETIQUETAS_CLASE_ACTIVO[asset.asset_class]}</dd>
        </div>
        <div>
          <dt className="text-xs text-tinta-suave">Moneda</dt>
          <dd>
            {asset.currency ?? (
              <span className="text-bloqueo">Desconocida: el análisis quedaría bloqueado.</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-tinta-suave">Bolsa o mercado</dt>
          <dd>{asset.exchange ?? '—'}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm">{meta.note}</p>
      {meta.requires_proxy && (
        <Aviso tono="advertencia" titulo="No es ejecutable" className="mt-2">
          <p>
            <code className="font-mono">{asset.symbol}</code> no se puede comprar ni vender
            directamente. Para simular hay que elegir un instrumento ejecutable (proxy).
            {meta.proxy ? (
              <>
                {' '}
                Sugerencia: <code className="font-mono">{meta.proxy.proxy}</code>. {meta.proxy.note}
              </>
            ) : null}{' '}
            Nada se sustituye en silencio: tú decides qué se analiza y qué se opera.
          </p>
        </Aviso>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Boton tamano="sm" onClick={() => onPoner(asset.symbol, 'a')}>
          Poner {asset.symbol} en A
        </Boton>
        <Boton tamano="sm" onClick={() => onPoner(asset.symbol, 'b')}>
          Poner {asset.symbol} en B
        </Boton>
        {proxy && proxy.proxy !== asset.symbol && (
          <>
            <Boton tamano="sm" onClick={() => onPoner(proxy.proxy, 'a')}>
              Poner el proxy {proxy.proxy} en A
            </Boton>
            <Boton tamano="sm" onClick={() => onPoner(proxy.proxy, 'b')}>
              Poner el proxy {proxy.proxy} en B
            </Boton>
          </>
        )}
      </div>
    </Tarjeta>
  );
}

export function CargaProveedor({
  rango,
  onRango,
  mostrarError,
  onInicioCarga,
  onIr,
}: {
  rango: Rango;
  onRango: (r: Rango) => void;
  mostrarError: boolean;
  onInicioCarga: () => void;
  onIr: (vista: VistaDatos) => void;
}) {
  const proveedores = useLab((s) => s.proveedores);
  const cargarPar = useLab((s) => s.cargarPar);
  const cargarSerie = useLab((s) => s.cargarSerie);
  const cancelarOperacion = useLab((s) => s.cancelarOperacion);
  const { cargando, error } = useOperacion('cargar');

  const porDefecto = proveedores.find((p) => p.is_default)?.name ?? proveedores[0]?.name ?? '';
  const [elegido, setElegido] = useState<string | null>(null);
  const proveedor = elegido ?? porDefecto;
  const info = proveedores.find((p) => p.name === proveedor);
  const enLinea = info?.kind === 'en_linea';

  const [simboloA, setSimboloA] = useState('');
  const [simboloB, setSimboloB] = useState('');
  const [refrescar, setRefrescar] = useState(false);
  const [consulta, setConsulta] = useState('');
  const [consultaHecha, setConsultaHecha] = useState<string | null>(null);
  const busqueda = usePeticion<AssetInfoOut[]>();
  const metadatos = usePeticion<AssetMetadataOut>();

  const errorFechas = errorRango(rango.inicio, rango.fin);
  const a = simboloA.trim();
  const b = simboloB.trim();
  const mismoSimbolo = a !== '' && a.toUpperCase() === b.toUpperCase();

  function cargarAmbas(e: FormEvent) {
    e.preventDefault();
    if (!a || !b || mismoSimbolo || errorFechas) return;
    onInicioCarga();
    void cargarPar({
      provider: proveedor,
      symbolA: a,
      symbolB: b,
      start: rango.inicio,
      end: rango.fin,
      refresh: enLinea && refrescar,
    });
  }

  function cargarUna(pierna: Pierna) {
    const simbolo = pierna === 'a' ? a : b;
    if (!simbolo || errorFechas) return;
    onInicioCarga();
    void cargarSerie(pierna, {
      provider: proveedor,
      symbol: simbolo,
      start: rango.inicio,
      end: rango.fin,
      refresh: enLinea && refrescar,
    });
  }

  function buscar(e: FormEvent) {
    e.preventDefault();
    const q = consulta.trim();
    if (!q) return;
    setConsultaHecha(q);
    void busqueda.ejecutar((signal) => api.buscarActivos(q, proveedor, { signal }));
  }

  function verMetadatos(simbolo: string) {
    void metadatos.ejecutar((signal) => api.metadatosActivo(simbolo, proveedor, { signal }));
  }

  function poner(simbolo: string, pierna: Pierna) {
    if (pierna === 'a') setSimboloA(simbolo);
    else setSimboloB(simbolo);
  }

  const opciones = proveedores.map((p) => ({ valor: p.name, etiqueta: p.label }));

  return (
    <div className="space-y-4" data-testid="panel-proveedor">
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Cargar dos series">
          <form className="space-y-3" onSubmit={cargarAmbas} aria-label="Cargar dos series">
            {opciones.length > 0 ? (
              <Selector
                etiqueta="Proveedor"
                valor={proveedor}
                opciones={opciones}
                onCambio={(v) => {
                  setElegido(v);
                  busqueda.reiniciar();
                  metadatos.reiniciar();
                }}
                ayuda="De dónde salen los precios. Yahoo necesita internet; los CSV y los SINTÉTICOS no."
              />
            ) : (
              <Cargando texto="Cargando los proveedores…" />
            )}
            {info && (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-tinta-suave">
                {[info.description, ...(info.notices ?? [])]
                  .filter((n, i, l) => l.indexOf(n) === i)
                  .map((n) => (
                    <li key={n}>{n}</li>
                  ))}
              </ul>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <CampoTexto
                etiqueta="Símbolo A"
                valor={simboloA}
                onCambio={setSimboloA}
                placeholder="p. ej. KO"
                maxLength={40}
                ayuda="Símbolo tal como lo usa el proveedor (en Yahoo: KO, ^GSPC, GC=F, BTC-USD…)."
              />
              <CampoTexto
                etiqueta="Símbolo B"
                valor={simboloB}
                onCambio={setSimboloB}
                placeholder="p. ej. PEP"
                maxLength={40}
                error={mismoSimbolo ? 'A y B no pueden ser el mismo activo.' : null}
                ayuda="La segunda pierna del par. Debe ser un activo distinto de A."
              />
            </div>
            <RangoFechas rango={rango} onCambio={onRango} deshabilitado={cargando} />
            {enLinea && (
              <Casilla
                etiqueta="Forzar una descarga nueva aunque haya datos en la caché"
                marcada={refrescar}
                onCambio={setRefrescar}
                ayuda="Una descarga nueva puede traer precios reajustados (otra instantánea). Los análisis anteriores se siguen reproduciendo con la suya."
              />
            )}
            <div className="flex flex-wrap gap-2">
              <Boton
                type="submit"
                variante="primario"
                cargando={cargando}
                disabled={!a || !b || mismoSimbolo || errorFechas !== null || !proveedor}
              >
                Cargar A y B
              </Boton>
              <Boton
                disabled={!a || cargando || errorFechas !== null}
                onClick={() => cargarUna('a')}
              >
                Cargar solo A
              </Boton>
              <Boton
                disabled={!b || cargando || errorFechas !== null}
                onClick={() => cargarUna('b')}
              >
                Cargar solo B
              </Boton>
            </div>
            <NotaFormulario>
              Un índice o un futuro se carga tal cual; después podrás elegir explícitamente su
              instrumento ejecutable (proxy) en «Par actual».
            </NotaFormulario>
          </form>
          {cargando && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Cargando
                texto={
                  enLinea
                    ? 'Descargando… (si el proveedor no responde, reintenta varias veces antes de avisar)'
                    : 'Cargando…'
                }
              />
              <Boton variante="secundario" tamano="sm" onClick={() => cancelarOperacion('cargar')}>
                Cancelar la carga
              </Boton>
            </div>
          )}
          {mostrarError && (
            <div className="mt-2">
              <MensajeError error={error} titulo="No se pudieron cargar las series" />
              <SugerenciaSinRed error={error} onIr={onIr} />
            </div>
          )}
        </Tarjeta>

        <Tarjeta titulo="Buscar un activo">
          <form className="space-y-3" onSubmit={buscar} role="search" aria-label="Buscar activos">
            <CampoTexto
              etiqueta={`Buscar en ${info?.label ?? 'el proveedor'}`}
              valor={consulta}
              onCambio={setConsulta}
              placeholder="Símbolo o nombre (p. ej. coca, ^GSPC, SINT)"
              maxLength={100}
              ayuda="Busca por símbolo o por nombre. «Ver metadatos» muestra si el activo es ejecutable y su proxy sugerido."
            />
            <div className="flex flex-wrap gap-2">
              <Boton type="submit" cargando={busqueda.cargando} disabled={!consulta.trim()}>
                Buscar
              </Boton>
              {busqueda.cargando && (
                <Boton variante="sutil" onClick={busqueda.cancelar}>
                  Cancelar
                </Boton>
              )}
            </div>
          </form>
          {busqueda.cargando && <Cargando className="mt-2" texto="Buscando…" />}
          <MensajeError
            error={busqueda.error}
            titulo="No se pudo buscar"
            className="mt-2"
            onCerrar={busqueda.reiniciar}
          />
          {busqueda.error && <SugerenciaSinRed error={busqueda.error} onIr={onIr} />}
          {busqueda.datos && !busqueda.cargando && (
            <TablaDatos
              className="mt-3"
              titulo={`Resultados para «${consultaHecha ?? ''}»`}
              filas={busqueda.datos}
              claveFila={(f) => `${f.provider}-${f.symbol}`}
              maxFilas={8}
              densa
              vacio="Sin resultados. Prueba con otro término o con otro proveedor."
              columnas={[
                {
                  clave: 'simbolo',
                  titulo: 'Símbolo',
                  valor: (f) => <code className="font-mono">{f.symbol}</code>,
                },
                {
                  clave: 'nombre',
                  titulo: 'Nombre',
                  valor: (f) => (
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {f.name}
                      {f.origin === 'SINTETICO' && <EtiquetaSintetico tamano="sm" />}
                    </span>
                  ),
                },
                {
                  clave: 'clase',
                  titulo: 'Clase',
                  valor: (f) => ETIQUETAS_CLASE_ACTIVO[f.asset_class],
                },
                { clave: 'moneda', titulo: 'Moneda', valor: (f) => f.currency ?? '—' },
                {
                  clave: 'acciones',
                  titulo: 'Acciones',
                  valor: (f) => (
                    <span className="flex flex-wrap gap-1">
                      <Boton
                        tamano="sm"
                        variante="sutil"
                        onClick={() => verMetadatos(f.symbol)}
                        aria-label={`Ver metadatos de ${f.symbol}`}
                      >
                        Ver metadatos
                      </Boton>
                      <Boton
                        tamano="sm"
                        variante="sutil"
                        onClick={() => poner(f.symbol, 'a')}
                        aria-label={`Poner ${f.symbol} en A`}
                      >
                        En A
                      </Boton>
                      <Boton
                        tamano="sm"
                        variante="sutil"
                        onClick={() => poner(f.symbol, 'b')}
                        aria-label={`Poner ${f.symbol} en B`}
                      >
                        En B
                      </Boton>
                    </span>
                  ),
                },
              ]}
            />
          )}
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-borde-suave pt-3">
            <p className="w-full text-xs text-tinta-suave">
              ¿Ya sabes el símbolo? Consulta sus metadatos antes de cargarlo:
            </p>
            {a && (
              <Boton tamano="sm" onClick={() => verMetadatos(a)}>
                Metadatos de {a}
              </Boton>
            )}
            {b && !mismoSimbolo && (
              <Boton tamano="sm" onClick={() => verMetadatos(b)}>
                Metadatos de {b}
              </Boton>
            )}
            {!a && !b && (
              <p className="text-xs text-tinta-suave">Escribe un símbolo en A o en B.</p>
            )}
          </div>
        </Tarjeta>
      </div>

      {metadatos.cargando && (
        <div className="flex flex-wrap items-center gap-3">
          <Cargando texto="Consultando los metadatos…" />
          <Boton tamano="sm" variante="sutil" onClick={metadatos.cancelar}>
            Cancelar
          </Boton>
        </div>
      )}
      <MensajeError
        error={metadatos.error}
        titulo="No se pudieron consultar los metadatos"
        onCerrar={metadatos.reiniciar}
      />
      {metadatos.error && <SugerenciaSinRed error={metadatos.error} onIr={onIr} />}
      {metadatos.datos && !metadatos.cargando && (
        <FichaMetadatos meta={metadatos.datos} onPoner={poner} />
      )}
    </div>
  );
}
