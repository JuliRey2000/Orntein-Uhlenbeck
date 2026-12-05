/**
 * Carga diferida de cada pestaña: el código de una pestaña (y Plotly) solo se descarga
 * al abrirla por primera vez. Cada pestaña exporta por defecto su componente desde
 * src/tabs/<Carpeta>/index.tsx.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

import type { PestanaId } from '@/lib/pestanas';

export const COMPONENTES_PESTANA: Record<PestanaId, LazyExoticComponent<ComponentType>> = {
  universo: lazy(() => import('@/tabs/Universo')),
  correlaciones: lazy(() => import('@/tabs/Correlaciones')),
  cointegracion: lazy(() => import('@/tabs/Cointegracion')),
  'spread-ou': lazy(() => import('@/tabs/SpreadOU')),
  estrategia: lazy(() => import('@/tabs/Estrategia')),
  backtest: lazy(() => import('@/tabs/Backtest')),
  simulacion: lazy(() => import('@/tabs/Simulacion')),
  exportacion: lazy(() => import('@/tabs/Exportacion')),
  aprende: lazy(() => import('@/tabs/Aprende')),
};
