/** Temas de «9. Aprende», en orden: del dato al resultado y a sus límites. */
export const SECCIONES_APRENDE = [
  {
    id: 'aprende-fundamentos',
    titulo: 'Rendimientos, correlación, cointegración y aptitud para OU',
    resumen: 'Tres preguntas distintas que se suelen confundir.',
  },
  {
    id: 'aprende-raices',
    titulo: 'Raíces unitarias: ADF y KPSS',
    resumen: 'Por qué primero se comprueba que cada precio sea I(1).',
  },
  {
    id: 'aprende-engle-granger',
    titulo: 'Engle–Granger y estado del par',
    resumen: 'Por qué su p-value no es el de un ADF ordinario.',
  },
  {
    id: 'aprende-multiples',
    titulo: 'Pruebas múltiples: Benjamini–Hochberg',
    resumen: 'Muchos intentos producen falsos descubrimientos.',
  },
  {
    id: 'aprende-spread',
    titulo: 'Spread y hedge ratio',
    resumen: 'Log frente a precios y la consistencia α–μ.',
  },
  {
    id: 'aprende-ou',
    titulo: 'El proceso de Ornstein–Uhlenbeck',
    resumen: 'λ, μ, σ, σ_eq, vida media y la transición exacta.',
  },
  {
    id: 'aprende-z',
    titulo: 'z-score, reglas y tamaño de las piernas',
    resumen: 'Cuándo entrar, salir y cuánto operar de cada activo.',
  },
  {
    id: 'aprende-backtest',
    titulo: 'Backtest sin información futura',
    resumen: 'División 60/20/20, ejecución en t+1 y prueba contaminada.',
  },
  {
    id: 'aprende-pnl',
    titulo: 'PnL y costes',
    resumen: 'Siempre con cantidades y precios, nunca con el spread.',
  },
  {
    id: 'aprende-metricas',
    titulo: 'Métricas',
    resumen: 'Qué mide cada una y cuánto error tiene.',
  },
  {
    id: 'aprende-ranking',
    titulo: 'Familia del universo y ranking',
    resumen: 'Por qué el p de un par cambia cuando se buscó entre muchos.',
  },
  {
    id: 'aprende-avance',
    titulo: 'Avance por ventanas (walk-forward)',
    resumen: 'Estimar, evaluar fuera de muestra y avanzar, sin tocar la prueba.',
  },
  {
    id: 'aprende-beta',
    titulo: 'Recalibración de β por tramos',
    resumen: 'Un OU por tramo, rebalanceos y poca potencia en cada tramo.',
  },
  {
    id: 'aprende-rejilla',
    titulo: 'Rejilla de umbrales y sesgo de selección',
    resumen: 'El mayor de K intentos sale alto aunque ninguno tenga ventaja real.',
  },
  {
    id: 'aprende-no-aplica',
    titulo: 'Cuándo NO aplica',
    resumen: 'Situaciones en que el método no tiene sentido.',
  },
  {
    id: 'aprende-glosario',
    titulo: 'Glosario',
    resumen: 'Textos del laboratorio para estados, conceptos y avisos.',
  },
] as const;

export type IdSeccionAprende = (typeof SECCIONES_APRENDE)[number]['id'];

/** Desplaza la vista hasta un tema y mueve el foco a su título (sin tocar el hash de la URL). */
export function irASeccion(id: string): void {
  const destino = document.getElementById(id);
  if (!destino) return;
  const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  destino.scrollIntoView?.({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
  destino.focus({ preventScroll: true });
}
