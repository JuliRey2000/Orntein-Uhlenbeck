import { memo, Suspense, useEffect, useState } from 'react';

import { BarraPestanas } from '@/app/BarraPestanas';
import { Cabecera } from '@/app/Cabecera';
import { PanelLateral } from '@/app/PanelLateral';
import { COMPONENTES_PESTANA } from '@/app/pestanas';
import { usePestanaActiva } from '@/app/usePestanaActiva';
import { AvisoEducativo } from '@/components/AvisoEducativo';
import { Cargando } from '@/components/Cargando';
import { LimiteError } from '@/components/LimiteError';
import { BandaSintetico } from '@/components/EtiquetaSintetico';
import { MensajeError } from '@/components/MensajeError';
import { idPanel, idTab, nombrePestana, PESTANAS, type PestanaId } from '@/lib/pestanas';
import { INTERVALO_SALUD_MS, labStore, selectEsSintetico, useLab, useOperacion } from '@/store';

/** Qué hace «Volver a intentarlo» en la cabecera y el panel lateral (G114). */
const TEXTO_REINTENTO_ZONA =
  'borra el último análisis y el backtest (el par y los parámetros se conservan: vuelve a analizar el par después) y dibuja de nuevo esta parte';

/** Borra lo que la cabecera y el panel lateral leen del análisis (decisión G114). */
function descartarAnalisis() {
  labStore.getState().descartarAnalisis();
}

/**
 * Estructura de la aplicación: cabecera, aviso educativo (siempre visible), barra de
 * pestañas, contenido y panel lateral de descarte.
 *
 * Una pestaña se monta la primera vez que se abre y queda montada (oculta) al cambiar
 * de pestaña: conserva su estado local y sus trabajos en curso. Su contenido está
 * memorizado (`ContenidoPestana`): cambiar de pestaña solo cambia el atributo `hidden` de
 * dos paneles y no vuelve a renderizar las pestañas montadas (decisión G97); cada pestaña
 * se actualiza solo cuando cambia lo que lee del store.
 */
export function App() {
  const activa = usePestanaActiva();
  const sintetico = useLab(selectEsSintetico);
  const { error: errorSalud } = useOperacion('salud');
  const [visitadas, setVisitadas] = useState<PestanaId[]>([activa]);
  if (!visitadas.includes(activa)) setVisitadas([...visitadas, activa]);

  useEffect(() => {
    void labStore.getState().iniciar();
  }, []);

  // Mientras la API no responde, se vuelve a comprobar cada 15 s: al volver, la cabecera y
  // la banda se actualizan solas y se repiten las cargas que fallaron (G99).
  useEffect(() => {
    if (!errorSalud) return;
    const id = window.setInterval(() => void labStore.getState().cargarSalud(), INTERVALO_SALUD_MS);
    return () => window.clearInterval(id);
  }, [errorSalud]);

  useEffect(() => {
    document.title = `${nombrePestana(activa)} · Laboratorio de Reversión a la Media`;
  }, [activa]);

  return (
    <div data-sintetico={sintetico} className="flex min-h-screen flex-col bg-fondo text-tinta">
      <a
        href="#contenido"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('contenido')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-superficie focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      {/* Cabecera y panel lateral tienen su propio límite de errores: un fallo en ellos no
          tapa el aviso educativo ni las pestañas (G110). Lo que leen del análisis es lo único
          que puede cambiar al reintentar: «Volver a intentarlo» lo borra (G114). */}
      <LimiteError
        ambito="zona"
        nombre="la cabecera"
        alReintentar={descartarAnalisis}
        textoReintento={TEXTO_REINTENTO_ZONA}
      >
        <Cabecera />
      </LimiteError>
      <AvisoEducativo variante="banda" />
      {sintetico && <BandaSintetico />}
      <BarraPestanas activa={activa} />

      {errorSalud && (
        <div className="mx-auto w-full max-w-[1600px] px-4 pt-4">
          <MensajeError
            error={errorSalud}
            titulo="No hay conexión con la API del laboratorio"
            onReintentar={() => void labStore.getState().iniciar()}
          />
        </div>
      )}

      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-4 lg:flex-row lg:items-start">
        <LimiteError
          ambito="zona"
          nombre="el panel «¿Por qué se descartó este par?»"
          alReintentar={descartarAnalisis}
          textoReintento={TEXTO_REINTENTO_ZONA}
          className="lg:order-2 lg:w-80 lg:shrink-0"
        >
          <PanelLateral className="lg:sticky lg:top-4 lg:order-2 lg:w-80 lg:shrink-0" />
        </LimiteError>
        <main
          id="contenido"
          tabIndex={-1}
          className="area-trabajo min-w-0 flex-1 rounded-lg p-1 outline-none sm:p-2 lg:order-1"
        >
          {PESTANAS.map(({ id }) => {
            const visible = id === activa;
            return (
              <section
                key={id}
                id={idPanel(id)}
                role="tabpanel"
                aria-labelledby={idTab(id)}
                hidden={!visible}
                data-testid={`panel-${id}`}
                className="space-y-6"
              >
                <h2 className="text-xl font-bold">{nombrePestana(id)}</h2>
                {visitadas.includes(id) && <ContenidoPestana id={id} />}
              </section>
            );
          })}
        </main>
      </div>

      <Pie />
    </div>
  );
}

/**
 * Contenido de una pestaña. Memorizado por su `id` (sin más props): el cambio de hash
 * re-renderiza la App, pero no las pestañas ya montadas (con todo el flujo hecho son
 * ≈27.000 nodos y el cambio congelaba la interfaz ~1 s en un equipo modesto). Un error al
 * renderizarla queda dentro de su límite de errores.
 */
const ContenidoPestana = memo(function ContenidoPestana({ id }: { id: PestanaId }) {
  const Componente = COMPONENTES_PESTANA[id];
  // El límite de errores deja fuera la cabecera y el aviso educativo (G102).
  return (
    <LimiteError nombre={nombrePestana(id)}>
      <Suspense fallback={<Cargando texto="Cargando la pestaña…" />}>
        <Componente />
      </Suspense>
    </LimiteError>
  );
});

function Pie() {
  const salud = useLab((s) => s.salud);
  return (
    <footer className="border-t border-borde bg-superficie">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-1 px-4 py-3 text-xs text-tinta-suave">
        <span>
          Laboratorio de Reversión a la Media · Herramienta educativa
          {salud ? ` · API ${salud.version} (código ${salud.code_version})` : ''}
        </span>
        <span aria-hidden="true">·</span>
        <a href="/docs" target="_blank" rel="noopener noreferrer" className="text-acento underline">
          Documentación de la API
        </a>
      </div>
    </footer>
  );
}
