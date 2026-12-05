/**
 * Generar un par SINTÉTICO (POST /api/data/synthetic): escenario y semilla. Funciona sin
 * internet y siempre queda etiquetado como SINTÉTICO (D5).
 */
import { useState, type FormEvent } from 'react';

import type { SyntheticRequest, SyntheticScenario } from '@/api/schema';
import {
  Boton,
  Cargando,
  CampoFecha,
  CampoNumero,
  EtiquetaSintetico,
  MensajeError,
  Selector,
  Tarjeta,
} from '@/components';
import { cx } from '@/lib/cx';
import { useLab, useOperacion } from '@/store';

import { NotaFormulario } from './Comunes';
import { ESCENARIOS, ORDEN_ESCENARIOS } from './utilidades';

const OBS_POR_DEFECTO = 1500;
const INICIO_SINTETICO = '2018-01-01';

export function GenerarSintetico() {
  const generarSintetico = useLab((s) => s.generarSintetico);
  const limpiarError = useLab((s) => s.limpiarError);
  const { cargando, error } = useOperacion('sintetico');

  const [escenario, setEscenario] = useState<SyntheticScenario>('cointegrado');
  const [semilla, setSemilla] = useState(7);
  const [nObs, setNObs] = useState(OBS_POR_DEFECTO);
  const [inicio, setInicio] = useState(INICIO_SINTETICO);

  function generar(e: FormEvent) {
    e.preventDefault();
    const peticion: SyntheticRequest = { scenario: escenario, seed: semilla };
    if (nObs !== OBS_POR_DEFECTO) peticion.n_obs = nObs;
    if (inicio && inicio !== INICIO_SINTETICO) peticion.start = inicio;
    void generarSintetico(peticion);
  }

  return (
    <div
      className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
      data-testid="panel-sintetico"
    >
      <Tarjeta
        className="border-2 border-sintetico-borde"
        titulo={
          <span className="flex items-center gap-2">
            Generar un par <EtiquetaSintetico tamano="sm" />
          </span>
        }
      >
        <form className="space-y-3" onSubmit={generar} aria-label="Generar un par SINTÉTICO">
          <Selector
            etiqueta="Escenario"
            valor={escenario}
            opciones={ORDEN_ESCENARIOS.map((e) => ({ valor: e, etiqueta: ESCENARIOS[e].titulo }))}
            onCambio={setEscenario}
            ayuda="Qué relación hay entre A y B por construcción. Las pruebas no la conocen: tienen que detectarla (o no) con los datos."
          />
          <CampoNumero
            etiqueta="Semilla"
            valor={semilla}
            onCambio={(v) => v !== null && setSemilla(v)}
            entero
            min={0}
            ayuda="La misma semilla y los mismos parámetros generan siempre los mismos precios (y los mismos símbolos): el análisis se puede reproducir."
          />
          <details className="rounded-md border border-borde-suave p-2 text-sm">
            <summary className="cursor-pointer font-medium">Opciones avanzadas</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <CampoNumero
                etiqueta="Observaciones"
                valor={nObs}
                onCambio={(v) => v !== null && setNObs(v)}
                entero
                min={2}
                max={20000}
                ayuda="Días hábiles a generar (lunes a viernes, sin festivos). Con menos de unas 840, la formación (60 %) no llega a 500 observaciones."
              />
              <CampoFecha
                etiqueta="Primera fecha"
                valor={inicio}
                onCambio={setInicio}
                min="1900-01-01"
                max="2100-12-31"
                ayuda="Fecha de la primera observación (si cae en fin de semana se usa el lunes siguiente)."
              />
            </div>
          </details>
          <div className="flex flex-wrap gap-2">
            <Boton type="submit" variante="primario" cargando={cargando}>
              Generar par SINTÉTICO
            </Boton>
          </div>
          <NotaFormulario>
            Sustituye el par actual. Los datos generados nunca se presentan como históricos: la
            etiqueta SINTÉTICO viaja con ellos a gráficos, tablas y exportaciones.
          </NotaFormulario>
        </form>
        {cargando && <Cargando className="mt-2" texto="Generando el par SINTÉTICO…" />}
        <MensajeError
          className="mt-2"
          error={error}
          titulo="No se pudo generar el par"
          onCerrar={() => limpiarError('sintetico')}
        />
      </Tarjeta>

      <Tarjeta titulo="Qué genera cada escenario">
        <ul className="space-y-2 text-sm" aria-label="Escenarios del generador">
          {ORDEN_ESCENARIOS.map((e) => (
            <li
              key={e}
              className={cx(
                'rounded-md border p-2',
                e === escenario
                  ? 'border-sintetico-borde bg-sintetico-fondo'
                  : 'border-borde-suave',
              )}
              aria-current={e === escenario ? 'true' : undefined}
            >
              <p className="font-semibold">{ESCENARIOS[e].titulo}</p>
              <p>{ESCENARIOS[e].descripcion}</p>
              <p className="text-tinta-suave">{ESCENARIOS[e].observar}</p>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  );
}
