import { EstadoPar } from '@/components/EstadoPar';
import { EtiquetaSintetico } from '@/components/EtiquetaSintetico';
import { cx } from '@/lib/cx';
import { irAPestana } from '@/lib/pestanas';
import {
  selectEsSintetico,
  selectEstadoPar,
  selectEtiquetaPar,
  useLab,
  useOperacion,
} from '@/store';

/** Estado de la conexión con la API (GET /api/health). */
function SaludApi({ className }: { className?: string }) {
  const salud = useLab((s) => s.salud);
  const { cargando, error } = useOperacion('salud');
  let texto: string;
  let tono: string;
  if (error) {
    texto = 'API no disponible';
    tono = 'border-bloqueo-borde bg-bloqueo-fondo text-bloqueo';
  } else if (!salud) {
    texto = cargando ? 'Conectando con la API…' : 'API sin comprobar';
    tono = 'border-borde bg-superficie text-tinta-suave';
  } else if (salud.status === 'degradado') {
    texto = 'API con problemas';
    tono = 'border-advertencia-borde bg-advertencia-fondo text-advertencia';
  } else {
    texto = 'API conectada';
    tono = 'border-evidencia-borde bg-evidencia-fondo text-evidencia';
  }
  const detalle = salud
    ? `Versión ${salud.version} · código ${salud.code_version}${salud.problems?.length ? ` · ${salud.problems.join(' · ')}` : ''}`
    : undefined;
  return (
    <span
      data-testid="salud-api"
      title={detalle}
      className={cx(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs',
        tono,
        className,
      )}
    >
      {texto}
    </span>
  );
}

/** Cabecera: nombre, par actual, estado del par, etiqueta SINTÉTICO y estado de la API. */
export function Cabecera() {
  const etiquetaPar = useLab(selectEtiquetaPar);
  const estado = useLab(selectEstadoPar);
  const desactualizado = useLab((s) => s.analisisDesactualizado);
  const sintetico = useLab(selectEsSintetico);

  return (
    <header className="border-b border-borde bg-superficie">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <h1 className="order-1 text-lg leading-tight font-bold">
          Laboratorio de Reversión a la Media
        </h1>
        <div
          className="order-3 flex min-w-0 basis-full flex-wrap items-center gap-2 text-sm lg:order-2 lg:flex-1 lg:basis-0"
          data-testid="cabecera-par"
        >
          <span className="text-tinta-suave">Par:</span>
          {etiquetaPar ? (
            <strong className="font-mono break-all">{etiquetaPar}</strong>
          ) : (
            <button
              type="button"
              onClick={() => irAPestana('universo')}
              className="text-acento hover:underline"
            >
              ninguno (elige uno en 1. Universo y datos)
            </button>
          )}
          {sintetico && <EtiquetaSintetico />}
          {etiquetaPar && <EstadoPar estado={estado} compacto />}
          {estado && desactualizado && (
            <span className="text-xs text-advertencia">(desactualizado: vuelve a analizar)</span>
          )}
        </div>
        <SaludApi className="order-2 ml-auto shrink-0 lg:order-3" />
      </div>
    </header>
  );
}
