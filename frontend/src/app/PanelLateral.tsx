import { PanelDescarte } from '@/components/PanelDescarte';
import { cx } from '@/lib/cx';
import { selectAnalisisPar, useLab } from '@/store';

/**
 * Panel lateral «¿Por qué se descartó este par?» (sección 11). Aparece cuando hay un
 * análisis y se puede plegar; en pantallas estrechas se muestra encima del contenido.
 */
export function PanelLateral({ className }: { className?: string }) {
  const analisis = useLab(selectAnalisisPar);
  const desactualizado = useLab((s) => s.analisisDesactualizado);
  const abierto = useLab((s) => s.ui.panelDescarteAbierto);
  const alternar = useLab((s) => s.alternarPanelDescarte);

  if (!analisis) return null;

  return (
    <aside
      aria-label="Razones del estado del par"
      data-testid="panel-lateral"
      className={cx(
        'rounded-lg border border-borde bg-superficie shadow-sm',
        abierto ? 'p-4' : 'p-2',
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls="contenido-panel-descarte"
        onClick={() => alternar()}
        className={cx(
          'flex w-full items-center justify-between gap-2 rounded text-sm font-semibold text-acento hover:underline',
          abierto && 'mb-3',
        )}
      >
        <span>{abierto ? 'Ocultar el panel' : '¿Por qué se descartó este par? (mostrar)'}</span>
        <span aria-hidden="true">{abierto ? '▾' : '▸'}</span>
      </button>
      <div id="contenido-panel-descarte" hidden={!abierto}>
        <PanelDescarte datos={analisis} desactualizado={desactualizado} />
      </div>
    </aside>
  );
}
