/**
 * Pestaña «1. Universo y datos» (secciones 2.1–2.5 de la especificación): fuentes de
 * datos, pares de ejemplo, búsqueda y metadatos de activos (con el proxy ejecutable
 * SUGERIDO de índices y futuros, nunca aplicado en silencio), carga de series, CSV,
 * generador SINTÉTICO, caché local, ficha de cada serie e informe de validación.
 */
import { useState } from 'react';

import { Boton, EtiquetaSintetico, Seccion } from '@/components';
import { irAPestana } from '@/lib/pestanas';
import { selectParCompleto, useLab } from '@/store';

import { CacheLocal } from './CacheLocal';
import { CargaProveedor } from './CargaProveedor';
import type { Rango, VistaDatos } from './Comunes';
import { Ejemplos } from './Ejemplos';
import { GenerarSintetico } from './GenerarSintetico';
import { InformeValidacion } from './InformeValidacion';
import { ParActual } from './ParActual';
import { PestanasInternas, type VistaInterna } from './PestanasInternas';
import { Proveedores } from './Proveedores';
import { SubirCsv } from './SubirCsv';
import { INICIO_POR_DEFECTO, hoyIso } from './utilidades';

const VISTAS: VistaInterna<VistaDatos>[] = [
  { id: 'ejemplos', titulo: 'Pares de ejemplo' },
  { id: 'proveedor', titulo: 'Buscar y cargar' },
  { id: 'csv', titulo: 'Subir un CSV' },
  {
    id: 'sintetico',
    titulo: (
      <>
        Generar <EtiquetaSintetico tamano="sm" />
      </>
    ),
  },
  { id: 'cache', titulo: 'Caché local' },
];

/** Quién inició la última carga (`cargar` es una sola operación del store). */
type OrigenCarga = 'ejemplos' | 'proveedor' | 'proxy';

export default function Universo() {
  const completo = useLab(selectParCompleto);
  const [vista, setVista] = useState<VistaDatos>('ejemplos');
  const [rango, setRango] = useState<Rango>(() => ({ inicio: INICIO_POR_DEFECTO, fin: hoyIso() }));
  const [origen, setOrigen] = useState<OrigenCarga | null>(null);

  function ir(v: VistaDatos) {
    setVista(v);
    document.getElementById('elegir-datos')?.scrollIntoView({ block: 'start' });
  }

  return (
    <>
      <Proveedores />

      <Seccion
        id="elegir-datos"
        titulo="¿De dónde salen los datos del par?"
        descripcion={
          <p>
            Un par son dos series de precios diarios: <strong>A</strong> y <strong>B</strong>. Elige
            un ejemplo, busca y carga activos de un proveedor, sube tus propios CSV, genera un par
            SINTÉTICO o reutiliza lo que ya está en la caché. Sin internet funcionan los SINTÉTICOS,
            los CSV y la caché.
          </p>
        }
      >
        <PestanasInternas
          etiqueta="Origen de los datos"
          vistas={VISTAS}
          activa={vista}
          onCambio={setVista}
        >
          {vista === 'ejemplos' && (
            <Ejemplos
              rango={rango}
              onRango={setRango}
              mostrarError={origen === 'ejemplos'}
              onInicioCarga={() => setOrigen('ejemplos')}
              onIr={ir}
            />
          )}
          {vista === 'proveedor' && (
            <CargaProveedor
              rango={rango}
              onRango={setRango}
              mostrarError={origen === 'proveedor'}
              onInicioCarga={() => setOrigen('proveedor')}
              onIr={ir}
            />
          )}
          {vista === 'csv' && <SubirCsv />}
          {vista === 'sintetico' && <GenerarSintetico />}
          {vista === 'cache' && <CacheLocal />}
        </PestanasInternas>
      </Seccion>

      <ParActual
        mostrarErrorCarga={origen === 'proxy'}
        onInicioCarga={() => setOrigen('proxy')}
        onIr={ir}
      />

      <InformeValidacion />

      {completo && (
        <Seccion
          titulo="Siguientes pasos"
          descripcion="Con los datos revisados, explora cómo se mueven juntos y después comprueba si hay evidencia de cointegración."
        >
          <div className="flex flex-wrap gap-2">
            <Boton onClick={() => irAPestana('correlaciones')}>Ir a 2. Correlaciones</Boton>
            <Boton variante="primario" onClick={() => irAPestana('cointegracion')}>
              Ir a 3. Cointegración y ranking
            </Boton>
          </div>
        </Seccion>
      )}
    </>
  );
}
