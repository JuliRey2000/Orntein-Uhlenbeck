/**
 * Subir un CSV propio (POST /api/data/csv, multipart). El usuario DEBE declarar moneda,
 * clase de activo y tipo de precio (D4). Cualquier indicio de datos sintéticos (columna
 * tipo_datos, nombre SINTETICO_…, semilla) los marca como SINTÉTICOS (D10).
 */
import { useId, useRef, useState, type FormEvent } from 'react';

import type { ClaveSerie } from '@/api';
import { Aviso, Boton, Cargando, CampoTexto, MensajeError, Selector, Tarjeta } from '@/components';
import { useLab, useOperacion, useShallow } from '@/store';

import { NotaFormulario } from './Comunes';
import {
  FORMULARIO_CSV_VACIO,
  OPCIONES_CLASE,
  OPCIONES_TIPO_PRECIO,
  erroresCsv,
  esArchivoGrande,
  formatTamano,
  type FormularioCsv,
} from './utilidades';

const DESTINOS: { valor: ClaveSerie; etiqueta: string }[] = [
  { valor: 'a', etiqueta: 'Serie A' },
  { valor: 'b', etiqueta: 'Serie B' },
  { valor: 'execA', etiqueta: 'Instrumento ejecutable de A (proxy)' },
  { valor: 'execB', etiqueta: 'Instrumento ejecutable de B (proxy)' },
];

export function SubirCsv() {
  const subirCsv = useLab((s) => s.subirCsv);
  const limpiarError = useLab((s) => s.limpiarError);
  const { hayA, hayB } = useLab(useShallow((s) => ({ hayA: !!s.par.a, hayB: !!s.par.b })));
  const { cargando, error } = useOperacion('csv');

  const idArchivo = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [destino, setDestino] = useState<ClaveSerie>('a');
  const [f, setF] = useState<FormularioCsv>(FORMULARIO_CSV_VACIO);
  const [intentado, setIntentado] = useState(false);
  const [subido, setSubido] = useState<string | null>(null);

  const errores = erroresCsv(f, archivo);
  const hayErrores = Object.keys(errores).length > 0;
  const ver = (k: keyof typeof errores) => (intentado ? (errores[k] ?? null) : null);
  const cambiar = <K extends keyof FormularioCsv>(k: K, v: FormularioCsv[K]) =>
    setF((x) => ({ ...x, [k]: v }));

  const opcionesDestino = DESTINOS.map((d) => ({
    ...d,
    deshabilitada: (d.valor === 'execA' && !hayA) || (d.valor === 'execB' && !hayB),
  }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    setSubido(null);
    if (hayErrores || !archivo || !f.asset_class || !f.price_type) return;
    const r = await subirCsv(destino, {
      archivo,
      nombreArchivo: archivo.name,
      symbol: f.symbol.trim(),
      currency: f.currency.trim().toUpperCase(),
      asset_class: f.asset_class,
      price_type: f.price_type,
      ...(f.name.trim() ? { name: f.name.trim() } : {}),
      ...(f.origin ? { origin: f.origin } : {}),
    });
    if (r) {
      setSubido(
        `«${r.series.asset.symbol}» quedó registrada como ${DESTINOS.find((d) => d.valor === destino)?.etiqueta ?? destino}.`,
      );
      setIntentado(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-testid="panel-csv">
      <Tarjeta titulo="Subir un archivo CSV">
        <form className="space-y-3" onSubmit={(e) => void enviar(e)} aria-label="Subir un CSV">
          <div className="space-y-1">
            <label htmlFor={idArchivo} className="text-sm font-medium">
              Archivo CSV
            </label>
            <input
              ref={entrada}
              id={idArchivo}
              type="file"
              accept=".csv,text/csv,text/plain"
              aria-invalid={ver('archivo') ? true : undefined}
              onChange={(e) => {
                setArchivo(e.target.files?.[0] ?? null);
                setSubido(null);
                limpiarError('csv');
              }}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-borde file:bg-superficie file:px-3 file:py-1.5 file:text-sm file:font-semibold hover:file:bg-fondo"
            />
            {archivo && (
              <p className="text-xs text-tinta-suave">
                {archivo.name} · {formatTamano(archivo.size)}
                {archivo.name.toUpperCase().startsWith('SINTETICO_') &&
                  ' · el nombre empieza por SINTETICO_: se tratará como SINTÉTICO'}
              </p>
            )}
            {ver('archivo') && <p className="text-xs text-bloqueo">{ver('archivo')}</p>}
          </div>
          <Selector
            etiqueta="Usar como"
            valor={destino}
            opciones={opcionesDestino}
            onCambio={setDestino}
            ayuda="Posición del par donde se coloca la serie. El ejecutable (proxy) solo tiene sentido si esa pierna ya existe."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <CampoTexto
              etiqueta="Símbolo *"
              valor={f.symbol}
              onCambio={(v) => cambiar('symbol', v)}
              placeholder="p. ej. KO"
              maxLength={40}
              error={ver('symbol')}
              ayuda="Identificador de la serie en el laboratorio. Subir otro archivo con el mismo símbolo crea otra instantánea."
            />
            <CampoTexto
              etiqueta="Nombre (opcional)"
              valor={f.name}
              onCambio={(v) => cambiar('name', v)}
              placeholder="p. ej. Coca-Cola"
              maxLength={120}
              ayuda="Nombre económico para mostrar. Si lo dejas vacío se usa el símbolo."
            />
            <CampoTexto
              etiqueta="Moneda *"
              valor={f.currency}
              onCambio={(v) => cambiar('currency', v.toUpperCase())}
              placeholder="USD"
              maxLength={3}
              error={ver('currency')}
              ayuda="Código ISO de 3 letras. Si A y B tienen monedas distintas, el análisis se bloquea."
            />
            <Selector
              etiqueta="Clase de activo *"
              valor={f.asset_class}
              opciones={[
                { valor: '', etiqueta: '— Elige —', deshabilitada: true },
                ...OPCIONES_CLASE,
              ]}
              onCambio={(v) => cambiar('asset_class', v)}
              ayuda="Decide el calendario (bolsa o cripto de 7 días) y si el activo es ejecutable (un índice o un futuro no lo es)."
            />
            <Selector
              etiqueta="Tipo de precio *"
              valor={f.price_type}
              opciones={[
                { valor: '', etiqueta: '— Elige —', deshabilitada: true },
                ...OPCIONES_TIPO_PRECIO,
              ]}
              onCambio={(v) => cambiar('price_type', v)}
              ayuda="«Cierre ajustado» incluye splits y dividendos (no se suman aparte en el PnL)."
            />
            <Selector
              etiqueta="Tipo de datos"
              valor={f.origin}
              opciones={[
                { valor: '', etiqueta: 'No lo declaro (se deduce del archivo)' },
                { valor: 'HISTORICO', etiqueta: 'Históricos' },
                { valor: 'SINTETICO', etiqueta: 'SINTÉTICOS' },
              ]}
              onCambio={(v) => cambiar('origin', v)}
              ayuda="Un indicio de datos sintéticos en el archivo (columna tipo_datos o nombre SINTETICO_…) siempre gana: nunca se presentan como históricos."
            />
          </div>
          {intentado && (ver('asset_class') || ver('price_type')) && (
            <ul className="list-disc pl-5 text-xs text-bloqueo">
              {ver('asset_class') && <li>{ver('asset_class')}</li>}
              {ver('price_type') && <li>{ver('price_type')}</li>}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Boton type="submit" variante="primario" cargando={cargando}>
              Subir y usar
            </Boton>
            <Boton
              variante="sutil"
              disabled={cargando}
              onClick={() => {
                setF(FORMULARIO_CSV_VACIO);
                setArchivo(null);
                setIntentado(false);
                setSubido(null);
                limpiarError('csv');
                if (entrada.current) entrada.current.value = '';
              }}
            >
              Vaciar el formulario
            </Boton>
          </div>
          <NotaFormulario>* Campo obligatorio.</NotaFormulario>
        </form>
        {cargando && <Cargando className="mt-2" texto="Subiendo y validando el archivo…" />}
        {subido && !error && (
          <Aviso tono="exito" className="mt-2">
            <p>{subido} Revisa su ficha y el informe de validación más abajo.</p>
          </Aviso>
        )}
        <MensajeError
          className="mt-2"
          error={error}
          titulo="No se pudo registrar el CSV"
          onCerrar={() => limpiarError('csv')}
        />
        {esArchivoGrande(error) && (
          <Aviso tono="info" titulo="¿Por qué es demasiado grande?" className="mt-2">
            <p>
              El servidor limita el tamaño de los archivos para no guardar cargas enormes. Un CSV
              diario de 20 años con las columnas <code>date</code> y <code>close</code> ocupa unos
              pocos cientos de KB: si el tuyo supera el límite, probablemente tiene columnas que no
              se usan o datos intradía (esta versión solo usa datos diarios). Quita columnas o
              acorta el rango y vuelve a intentarlo.
            </p>
          </Aviso>
        )}
      </Tarjeta>

      <Tarjeta titulo="Formato del archivo">
        <div className="space-y-2 text-sm">
          <p>
            Columnas <code>date</code> y <code>close</code> (opcionales <code>open</code>,{' '}
            <code>high</code>, <code>low</code>, <code>volume</code> y <code>tipo_datos</code>).
            Fechas en formato AAAA-MM-DD, una fila por día.
          </p>
          <pre className="overflow-x-auto rounded-md border border-borde bg-fondo p-2 font-mono text-xs">
            {'date,close\n2020-01-02,54.21\n2020-01-03,54.05\n2020-01-06,54.33'}
          </pre>
          <ul className="list-disc space-y-1 pl-4 text-tinta-suave">
            <li>
              Separador: coma, punto y coma o tabulador. Con punto y coma se acepta la coma decimal
              (como exporta Excel en español).
            </li>
            <li>
              Los días sin precio se informan y se excluyen: el laboratorio nunca los rellena.
            </li>
            <li>
              Los CSV de <code>examples/data/</code> son SINTÉTICOS (empiezan por{' '}
              <code>SINTETICO_</code>) y se etiquetan así aunque declares otra cosa.
            </li>
          </ul>
        </div>
      </Tarjeta>
    </div>
  );
}
