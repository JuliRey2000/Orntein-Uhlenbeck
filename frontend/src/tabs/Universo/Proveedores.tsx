/**
 * Proveedores de datos habilitados en el servidor (GET /api/providers): qué ofrece cada
 * uno y sus avisos (Yahoo es una fuente gratuita no oficial; los SINTÉTICOS no son
 * históricos). Las claves de API nunca llegan al navegador.
 */
import type { ProviderOut } from '@/api/schema';
import { Cargando, EtiquetaSintetico, MensajeError, Seccion } from '@/components';
import { cx } from '@/lib/cx';
import { useLab, useOperacion } from '@/store';

const TIPOS: Record<ProviderOut['kind'], string> = {
  en_linea: 'Descarga en línea (necesita internet)',
  archivo: 'Archivo CSV que subes tú',
  sintetico: 'Generador con semilla (sin internet)',
};

export function Proveedores() {
  const proveedores = useLab((s) => s.proveedores);
  const cargarCatalogos = useLab((s) => s.cargarCatalogos);
  const { cargando, error } = useOperacion('catalogos');

  return (
    <Seccion
      titulo="Fuentes de datos"
      descripcion={
        <p>
          El laboratorio puede leer precios de tres tipos de fuente. Los datos{' '}
          <strong>SINTÉTICOS</strong> los genera el propio laboratorio con una semilla: sirven para
          aprender sin internet, pero nunca son precios históricos.
        </p>
      }
    >
      <MensajeError
        error={error}
        titulo="No se pudieron cargar los proveedores"
        onReintentar={() => void cargarCatalogos()}
      />
      {cargando && proveedores.length === 0 && <Cargando texto="Cargando los proveedores…" />}
      {!cargando && !error && proveedores.length === 0 && (
        <p className="text-sm text-tinta-suave">El servidor no informó ningún proveedor.</p>
      )}
      {proveedores.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-3" data-testid="lista-proveedores">
          {proveedores.map((p) => (
            <li
              key={p.name}
              className={cx(
                'space-y-2 rounded-lg border bg-superficie p-3 text-sm',
                p.synthetic ? 'border-2 border-sintetico-borde' : 'border-borde',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-semibold">{p.label}</h4>
                {p.synthetic && <EtiquetaSintetico tamano="sm" />}
                {p.is_default && (
                  <span className="rounded border border-borde px-1.5 text-xs text-tinta-suave">
                    Por defecto
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-tinta-suave">{TIPOS[p.kind]}</p>
              <p>{p.description}</p>
              {(p.notices ?? []).filter((n) => n !== p.description).length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-xs text-tinta-suave">
                  {(p.notices ?? [])
                    .filter((n) => n !== p.description)
                    .map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}
