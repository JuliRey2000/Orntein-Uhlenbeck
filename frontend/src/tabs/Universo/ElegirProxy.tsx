/**
 * Elegir el instrumento ejecutable (proxy) de una pierna que no se puede operar (índice o
 * futuro), según D1 y A2: el proxy se SUGIERE, nunca se aplica en silencio. Dos modos:
 * (a) analizar y operar el proxy (preseleccionado) o (b) analizar el índice y operar el
 * proxy, con el aviso del riesgo de base. Siempre queda visible qué se analiza y qué se opera.
 */
import { useId, useState } from 'react';

import type { SeriesMetaOut } from '@/api/schema';
import { Aviso, Boton, CampoTexto } from '@/components';
import { useLab, useOperacion } from '@/store';

type Modo = 'operar_proxy' | 'indice_y_proxy';

export function ElegirProxy({
  pierna,
  meta,
  ejecutable,
  onInicioCarga,
}: {
  pierna: 'a' | 'b';
  /** Serie analizada (no ejecutable). */
  meta: SeriesMetaOut;
  /** Ejecutable ya elegido para esta pierna, si lo hay. */
  ejecutable: SeriesMetaOut | null;
  onInicioCarga: () => void;
}) {
  const proxies = useLab((s) => s.proxies);
  const cargarSerie = useLab((s) => s.cargarSerie);
  const quitarSerie = useLab((s) => s.quitarSerie);
  const { cargando } = useOperacion('cargar');
  const nombreGrupo = useId();

  const simbolo = meta.asset.symbol;
  const catalogo = proxies.find((p) => p.reference.toUpperCase() === simbolo.toUpperCase());
  const sugerido = meta.asset.suggested_proxy ?? catalogo?.proxy ?? '';
  const [proxy, setProxy] = useState(sugerido);
  const [modo, setModo] = useState<Modo>('operar_proxy');
  const letra = pierna.toUpperCase();
  const claveEjecutable = pierna === 'a' ? 'execA' : 'execB';
  const inicio = meta.requested_start ?? meta.coverage_start ?? null;
  const fin = meta.requested_end ?? meta.coverage_end ?? null;
  const p = proxy.trim();
  const mismo = p.toUpperCase() === simbolo.toUpperCase();

  function aplicar() {
    if (!p || mismo || !inicio || !fin) return;
    onInicioCarga();
    void cargarSerie(modo === 'operar_proxy' ? pierna : claveEjecutable, {
      provider: meta.asset.provider,
      symbol: p,
      start: inicio,
      end: fin,
    });
  }

  if (ejecutable) {
    return (
      <div className="space-y-2" data-testid={`proxy-${pierna}`}>
        <Aviso
          tono="advertencia"
          titulo={`Pierna ${letra}: se analiza un índice y se opera otro instrumento`}
        >
          <p>
            Se analiza <code className="font-mono">{simbolo}</code> y se opera{' '}
            <code className="font-mono">{ejecutable.asset.symbol}</code> (elegido por ti). La señal
            sale de una serie y el PnL de otra: hay <strong>riesgo de base</strong>.
            {catalogo?.note ? ` ${catalogo.note}` : ''} Solo se usan las fechas en que cotizan los
            dos (sin rellenar).
          </p>
        </Aviso>
        <Boton tamano="sm" variante="peligro" onClick={() => quitarSerie(claveEjecutable)}>
          Quitar el ejecutable de {letra}
        </Boton>
      </div>
    );
  }

  return (
    <div
      className="space-y-3 rounded-lg border-2 border-advertencia-borde bg-advertencia-fondo p-3 text-sm"
      data-testid={`proxy-${pierna}`}
    >
      <p className="font-semibold text-advertencia">
        <span aria-hidden="true">⚠️ </span>
        {simbolo} no se puede comprar ni vender: elige un instrumento ejecutable
      </p>
      <p>
        El análisis estadístico se muestra igual, pero la simulación de la estrategia queda
        bloqueada hasta que elijas un proxy. Nada se sustituye en silencio.
        {sugerido ? (
          <>
            {' '}
            Sugerencia: <code className="font-mono">{sugerido}</code>.
          </>
        ) : null}
      </p>
      <CampoTexto
        etiqueta="Instrumento ejecutable (proxy)"
        valor={proxy}
        onCambio={setProxy}
        placeholder="p. ej. SPY"
        maxLength={40}
        error={mismo ? 'El proxy debe ser un instrumento distinto de la serie analizada.' : null}
        ayuda="Un ETF o activo que se pueda operar y siga a la referencia. Se descarga del mismo proveedor y en el mismo rango de fechas."
      />
      <fieldset className="space-y-2">
        <legend className="font-medium">¿Qué quieres hacer con él?</legend>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name={nombreGrupo}
            checked={modo === 'operar_proxy'}
            onChange={() => setModo('operar_proxy')}
            className="mt-1 accent-acento"
          />
          <span>
            <strong>Analizar y operar el proxy</strong> (recomendado): la pierna {letra} pasa a ser{' '}
            {p ? <code className="font-mono">{p}</code> : 'el proxy'}. Señal y PnL salen del mismo
            instrumento.
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name={nombreGrupo}
            checked={modo === 'indice_y_proxy'}
            onChange={() => setModo('indice_y_proxy')}
            className="mt-1 accent-acento"
          />
          <span>
            <strong>Analizar el índice y operar el proxy</strong>: se analiza{' '}
            <code className="font-mono">{simbolo}</code> y se opera{' '}
            {p ? <code className="font-mono">{p}</code> : 'el proxy'}. Hay riesgo de base
            {catalogo?.note ? ` (${catalogo.note})` : ''}.
          </span>
        </label>
      </fieldset>
      <Boton
        variante="primario"
        tamano="sm"
        cargando={cargando}
        disabled={!p || mismo || !inicio || !fin}
        onClick={aplicar}
      >
        {modo === 'operar_proxy'
          ? `Usar ${p || 'el proxy'} como serie ${letra}`
          : `Operar ${letra} con ${p || 'el proxy'}`}
      </Boton>
    </div>
  );
}
