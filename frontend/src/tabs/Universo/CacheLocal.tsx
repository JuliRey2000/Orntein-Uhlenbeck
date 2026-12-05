/**
 * Series guardadas en la caché local del servidor (GET /api/data/cache). Funciona sin
 * internet: cada instantánea es inmutable y usarla reproduce exactamente sus precios.
 */
import { useEffect, useMemo, useState } from 'react';

import { api, esMetaSintetica } from '@/api';
import type { SeriesMetaOut } from '@/api/schema';
import {
  Boton,
  Cargando,
  CampoTexto,
  EtiquetaSintetico,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { etiquetaProveedor } from '@/lib/estados';
import { formatCobertura, formatFechaHora } from '@/lib/format';
import { useLab } from '@/store';

import { usePeticion } from './usePeticion';

export function CacheLocal() {
  const usarSerie = useLab((s) => s.usarSerie);
  const proveedores = useLab((s) => s.proveedores);
  const peticion = usePeticion<SeriesMetaOut[]>();
  const { ejecutar } = peticion;
  const [filtro, setFiltro] = useState('');
  const [usada, setUsada] = useState<string | null>(null);

  useEffect(() => {
    void ejecutar((signal) => api.cache({}, { signal }));
  }, [ejecutar]);

  const filas = useMemo(() => {
    const t = filtro.trim().toUpperCase();
    const todas = peticion.datos ?? [];
    if (!t) return todas;
    return todas.filter(
      (m) =>
        m.asset.symbol.toUpperCase().includes(t) ||
        m.asset.name.toUpperCase().includes(t) ||
        m.asset.provider.toUpperCase().includes(t),
    );
  }, [peticion.datos, filtro]);

  const nombreProveedor = (n: string) =>
    proveedores.find((p) => p.name === n)?.label ?? etiquetaProveedor(n);

  function usar(meta: SeriesMetaOut, clave: 'a' | 'b') {
    usarSerie(clave, meta);
    setUsada(`«${meta.asset.symbol}» se usa como serie ${clave.toUpperCase()}.`);
  }

  return (
    <Tarjeta
      titulo="Series en la caché local"
      acciones={
        <Boton
          tamano="sm"
          cargando={peticion.cargando}
          onClick={() => void ejecutar((signal) => api.cache({}, { signal }))}
        >
          Actualizar la lista
        </Boton>
      }
    >
      <div className="space-y-3" data-testid="panel-cache">
        <p className="text-sm text-tinta-suave">
          Cada descarga, CSV o par SINTÉTICO queda guardado como una instantánea inmutable. Usar una
          instantánea no descarga nada: sirve sin conexión y reproduce exactamente los mismos
          precios.
        </p>
        <CampoTexto
          etiqueta="Filtrar"
          valor={filtro}
          onCambio={setFiltro}
          placeholder="Símbolo, nombre o proveedor"
          className="max-w-sm"
        />
        {peticion.cargando && !peticion.datos && <Cargando texto="Leyendo la caché…" />}
        <MensajeError error={peticion.error} titulo="No se pudo leer la caché" />
        {usada && (
          <p role="status" className="text-sm text-evidencia">
            <span aria-hidden="true">✅ </span>
            {usada}
          </p>
        )}
        {peticion.datos && (
          <TablaDatos
            titulo="Instantáneas guardadas"
            filas={filas}
            claveFila={(m, i) => m.snapshot_id ?? `${m.asset.provider}-${m.asset.symbol}-${i}`}
            maxFilas={15}
            densa
            vacio={
              peticion.datos.length === 0
                ? 'La caché está vacía: carga datos de un proveedor, sube un CSV o genera un par SINTÉTICO.'
                : 'Ninguna serie coincide con el filtro.'
            }
            columnas={[
              {
                clave: 'simbolo',
                titulo: 'Símbolo',
                valor: (m) => (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    <code className="font-mono">{m.asset.symbol}</code>
                    {esMetaSintetica(m) && <EtiquetaSintetico tamano="sm" />}
                  </span>
                ),
              },
              { clave: 'nombre', titulo: 'Nombre', valor: (m) => m.asset.name },
              {
                clave: 'proveedor',
                titulo: 'Proveedor',
                valor: (m) => nombreProveedor(m.asset.provider),
              },
              { clave: 'cobertura', titulo: 'Cobertura', valor: (m) => formatCobertura(m) },
              {
                clave: 'descarga',
                titulo: 'Descarga',
                ayuda: 'Fecha y hora (UTC) de la descarga o de la lectura del archivo.',
                valor: (m) => (esMetaSintetica(m) ? 'No aplica' : formatFechaHora(m.retrieved_at)),
              },
              {
                clave: 'usar',
                titulo: 'Usar como',
                valor: (m) => (
                  <span className="flex flex-wrap gap-1">
                    <Boton
                      tamano="sm"
                      variante="sutil"
                      onClick={() => usar(m, 'a')}
                      aria-label={`Usar ${m.asset.symbol} como serie A`}
                    >
                      A
                    </Boton>
                    <Boton
                      tamano="sm"
                      variante="sutil"
                      onClick={() => usar(m, 'b')}
                      aria-label={`Usar ${m.asset.symbol} como serie B`}
                    >
                      B
                    </Boton>
                  </span>
                ),
              },
            ]}
          />
        )}
      </div>
    </Tarjeta>
  );
}
