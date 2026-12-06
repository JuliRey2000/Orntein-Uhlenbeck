/**
 * Pestaña «5. Estrategia» (sección 7 de la especificación; decisiones S1–S12 y C1–C5).
 *
 * Explica las reglas de entrada y salida, su prioridad, la máquina de estados y el
 * dimensionamiento de las piernas, y deja editar los parámetros de la estrategia y de los
 * costes (con validación y ayuda). Los cambios se guardan en el estado común y se usan en
 * el próximo backtest («6. Backtest y riesgo»). Si el OU no es válido, la estrategia está
 * bloqueada; si el par no es ✅, cualquier resultado es solo ilustrativo.
 *
 * Fase 4: la recalibración de β (en los parámetros) y el ajuste de umbrales con una rejilla
 * evaluada solo en la validación (`AjusteUmbrales`, sección «estrategia-ajuste»).
 */
import { Boton, IndiceSecciones, Seccion, type EntradaIndice } from '@/components';
import { irAPestana } from '@/lib/pestanas';

import { AjusteUmbrales } from './AjusteUmbrales';
import { Dimensionamiento } from './Dimensionamiento';
import { EstadoEstrategia } from './EstadoEstrategia';
import { FormularioCostes, FormularioEstrategia } from './FormularioParametros';
import { GraficoUmbrales } from './GraficoUmbrales';
import { MaquinaEstados } from './MaquinaEstados';
import { Reglas } from './Reglas';

const ENTRADAS: readonly EntradaIndice[] = [
  { id: 'estrategia-reglas', texto: '1. Reglas' },
  { id: 'estrategia-parametros', texto: '2. Parámetros' },
  { id: 'estrategia-costes', texto: '3. Costes' },
  { id: 'estrategia-umbrales', texto: '4. z-score y umbrales' },
  { id: 'estrategia-ajuste', texto: '5. Ajuste de umbrales (validación)' },
  { id: 'estrategia-dimensionamiento', texto: '6. Tamaño de las piernas' },
  { id: 'estrategia-estados', texto: '7. Estados, β negativo y cortos' },
];

export default function Estrategia() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="max-w-3xl text-sm text-tinta-suave">
          La estrategia de reversión a la media apuesta a que el spread vuelve a su referencia
          estadística del modelo (μ) cuando se aleja mucho de ella, medido en desviaciones de
          equilibrio (z). Aquí ves sus reglas y eliges sus parámetros y costes; la simulación está
          en «6. Backtest y riesgo».
        </p>
        <IndiceSecciones entradas={ENTRADAS} />
        <EstadoEstrategia />
      </div>

      <Seccion
        id="estrategia-reglas"
        titulo="Reglas de entrada y salida"
        descripcion="Primero la idea, después la regla exacta y un ejemplo con los umbrales actuales."
      >
        <Reglas />
      </Seccion>

      <Seccion
        id="estrategia-parametros"
        titulo="Parámetros de la estrategia"
        descripcion="Los valores por defecto son los de la especificación. Un cambio se aplica al salir del campo (o con Intro) y vale para el próximo backtest; si no es válido, se explica y no se aplica."
        acciones={
          <Boton variante="secundario" tamano="sm" onClick={() => irAPestana('backtest')}>
            Ir a 6. Backtest y riesgo
          </Boton>
        }
      >
        <FormularioEstrategia />
      </Seccion>

      <Seccion
        id="estrategia-costes"
        titulo="Costes de transacción y de financiación"
        descripcion="Todo backtest descuenta comisiones, bid-ask/slippage, préstamo de cortos y financiación del apalancamiento. Sin costes, una estrategia de pares parece mucho mejor de lo que es."
      >
        <FormularioCostes />
      </Seccion>

      <Seccion
        id="estrategia-umbrales"
        titulo="z-score y umbrales"
        descripcion="El z-score del modelo (μ y σ_eq estimados solo con la formación) con las líneas de entrada, salida y stop que elegiste. Sirve para ver cuántas veces cruza los umbrales, no para elegirlos mirando el resultado."
      >
        <GraficoUmbrales />
      </Seccion>

      <Seccion
        id="estrategia-ajuste"
        titulo="Ajuste de umbrales con la validación"
        descripcion="Una rejilla de combinaciones de entrada, salida y stop simuladas solo en la validación. Elegir la de mayor Sharpe sobreajusta a la validación: nunca se aplica sola y, si la usas, queda registrada su procedencia."
      >
        <AjusteUmbrales />
      </Seccion>

      <Seccion
        id="estrategia-dimensionamiento"
        titulo="Tamaño de las piernas"
        descripcion="Cuántas unidades de cada activo se compran o venden al entrar."
      >
        <Dimensionamiento />
      </Seccion>

      <Seccion
        id="estrategia-estados"
        titulo="Máquina de estados, β negativo y ventas en corto"
        descripcion="Cómo pasa la estrategia de un estado a otro y qué ocurre cuando β es negativo o no se permiten cortos."
      >
        <MaquinaEstados />
      </Seccion>
    </div>
  );
}
