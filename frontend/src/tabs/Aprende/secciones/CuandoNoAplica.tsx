import { Tarjeta } from '@/components';
import { irAPestana, nombrePestana, type PestanaId } from '@/lib/pestanas';

import { SeccionAprende } from '../SeccionAprende';

interface Caso {
  titulo: string;
  porque: string;
  donde: PestanaId;
}

const CASOS: readonly Caso[] = [
  {
    titulo: 'No hay evidencia de cointegración',
    porque:
      'Si Engle–Granger (con el p ajustado) no rechaza, el spread no se distingue de un paseo aleatorio: no hay un nivel al que volver.',
    donde: 'cointegracion',
  },
  {
    titulo: 'Solo hay correlación',
    porque:
      'Moverse juntos día a día no implica que las diferencias acumuladas se corrijan. Dos activos con correlación 0,9 pueden separarse sin límite.',
    donde: 'correlaciones',
  },
  {
    titulo: 'El OU no es válido',
    porque:
      'Sin un b estimado entre 0 y 1 y sin rechazo de la raíz unitaria no hay λ, μ, σ_eq, vida media, bandas ni z-score, y por tanto no hay estrategia.',
    donde: 'spread-ou',
  },
  {
    titulo: 'La vida media está fuera de rango',
    porque:
      'Menos de 1 día no se puede operar ni estimar con datos diarios; más de 126 días es demasiado lenta para este horizonte y el capital queda inmovilizado.',
    donde: 'spread-ou',
  },
  {
    titulo: 'La relación es inestable o cambió',
    porque:
      'Si muchas ventanas fallan o β cambia de signo, la relación depende del periodo. Una fusión, un cambio regulatorio o de negocio puede romperla: el pasado no la garantiza.',
    donde: 'cointegracion',
  },
  {
    titulo: 'Los costes superan el movimiento',
    porque:
      'Con σ_eq pequeña, el movimiento capturado entre la entrada y la salida puede no cubrir comisiones, slippage y el préstamo de los cortos.',
    donde: 'backtest',
  },
  {
    titulo: 'No se puede vender en corto',
    porque:
      'Una estrategia de pares necesita las dos piernas. Sin cortos (p. ej. cripto spot sin derivados), con β > 0 ninguna señal es ejecutable.',
    donde: 'estrategia',
  },
  {
    titulo: 'El instrumento no se puede operar',
    porque:
      'Un índice o un futuro continuo no se compra directamente: hace falta un instrumento ejecutable (ETF u otro proxy), con su propio precio y costes.',
    donde: 'universo',
  },
  {
    titulo: 'Las series son casi idénticas',
    porque:
      'El mismo activo, o dos series proporcionales, dan un spread que solo es ruido de redondeo: un p-value de 0 no es evidencia.',
    donde: 'cointegracion',
  },
  {
    titulo: 'Hay pocos datos u operaciones',
    porque:
      'Con menos de 500 observaciones en formación no hay análisis; con menos de 10 operaciones, las métricas no permiten conclusiones estadísticas.',
    donde: 'backtest',
  },
  {
    titulo: 'Se probaron muchos pares',
    porque:
      'Al buscar entre cientos de pares aparecen «descubrimientos» por azar. Sin la corrección por pruebas múltiples, el primer puesto del ranking puede ser un falso positivo.',
    donde: 'cointegracion',
  },
  {
    titulo: 'Se miró la prueba antes de decidir',
    porque:
      'Si los umbrales se ajustan después de ver la prueba, ese resultado ya no es fuera de muestra: queda contaminado para siempre.',
    donde: 'backtest',
  },
];

export function CuandoNoAplica() {
  return (
    <SeccionAprende
      id="aprende-no-aplica"
      descripcion="Reconocer estas situaciones es tan importante como saber aplicar el método. El laboratorio las detecta y las muestra en el panel «¿Por qué se descartó este par?»."
    >
      <ul className="grid gap-3 md:grid-cols-2" data-testid="casos-no-aplica">
        {CASOS.map((c) => (
          <li key={c.titulo}>
            <Tarjeta titulo={c.titulo} className="h-full">
              <p className="text-sm">{c.porque}</p>
              <button
                type="button"
                className="mt-2 text-sm text-acento underline"
                onClick={() => irAPestana(c.donde)}
              >
                Dónde se ve: {nombrePestana(c.donde)}
              </button>
            </Tarjeta>
          </li>
        ))}
      </ul>
      <p className="text-sm text-tinta-suave">
        Y aunque nada de lo anterior ocurra, un resultado con evidencia describe la ventana
        evaluada: no garantiza que la relación se mantenga fuera de ella.
      </p>
    </SeccionAprende>
  );
}
