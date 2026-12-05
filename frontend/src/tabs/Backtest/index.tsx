/**
 * Pestaña «6. Backtest y riesgo» (secciones 8–11 de la especificación; decisiones A6, A10,
 * C1–C5, F24–F27 y F44).
 *
 * - Backtest del par actual con /api/backtest: formación (dentro de muestra, ilustrativa)
 *   y validación. NUNCA la prueba (include_test = false siempre).
 * - Comparación entre pares (/api/backtest/compare) como trabajo con progreso y cancelación.
 * - Estudios: la única vía para ejecutar la prueba fuera de muestra, una vez, con su marca
 *   de contaminación.
 */
import { IndiceSecciones, Seccion, type EntradaIndice } from '@/components';
import { useLab } from '@/store';

import { Comparacion } from './Comparacion';
import { EjecutarBacktest } from './EjecutarBacktest';
import { Estudios } from './Estudios';
import { ResultadoBacktest } from './ResultadoBacktest';
import { desplazarA } from './utilidades';

const ENTRADAS: readonly EntradaIndice[] = [
  { id: 'bt-ejecutar', texto: '1. Ejecutar' },
  { id: 'bt-resultado', texto: '2. Resultado' },
  { id: 'bt-comparar', texto: '3. Comparar pares' },
  { id: 'bt-estudios', texto: '4. Estudio y prueba fuera de muestra' },
];

export default function Backtest() {
  const backtest = useLab((s) => s.backtest);
  const abrirEstudio = useLab((s) => s.abrirEstudio);

  function abrir(id: string) {
    void abrirEstudio(id).then((r) => {
      if (r) desplazarA('bt-estudio-activo');
    });
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="max-w-3xl text-sm text-tinta-suave">
          El backtest aplica las reglas de «5. Estrategia» día a día, con costes, y mide el
          resultado y el riesgo. La formación se usó para estimar el modelo (dentro de muestra); la
          validación no. La prueba se reserva para un estudio y se ejecuta una sola vez.
        </p>
        <IndiceSecciones entradas={ENTRADAS} />
      </div>

      <Seccion
        id="bt-ejecutar"
        titulo="Backtest de formación y validación"
        descripcion="Señal con el cierre de t, ejecución al cierre de t+1; capital, costes y apalancamiento como en «5. Estrategia»."
      >
        <EjecutarBacktest onAbrirEstudio={abrir} />
      </Seccion>

      {backtest && <ResultadoBacktest backtest={backtest} />}

      <Seccion
        id="bt-comparar"
        titulo="Comparar pares en validación"
        descripcion="Misma estrategia y mismos costes en varios pares, cada uno con su capital. Sirve para ver diferencias de comportamiento, no para elegir el «mejor» par: con muchos pares, alguno parecerá bueno por azar."
      >
        <Comparacion />
      </Seccion>

      <Seccion
        id="bt-estudios"
        titulo="Estudio y prueba fuera de muestra"
        descripcion="Un estudio congela el par, sus datos y la división, y es el único lugar donde se ejecuta la prueba."
      >
        <Estudios onAbrirEstudio={abrir} />
      </Seccion>
    </div>
  );
}
