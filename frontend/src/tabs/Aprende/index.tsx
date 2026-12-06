/**
 * Pestaña «9. Aprende»: recorrido teórico del laboratorio, de los rendimientos a los límites
 * del método. Los temas 11 a 14 (fase 4) amplían el recorrido: familia del universo y ranking,
 * avance por ventanas (walk-forward), recalibración de β y rejilla de umbrales con su sesgo de
 * selección; van tras «Métricas» para no renumerar los diez primeros. Cada tema sigue el orden intuición → fórmula (KaTeX) → ejemplo numérico; los
 * números se calculan en ejemplos.ts (y se prueban contra docs/MATEMATICAS.md). Los textos
 * del laboratorio (estados, conceptos, métricas, avisos) vienen de GET /api/glossary.
 *
 * El índice usa botones (no enlaces «#…»): el hash de la URL selecciona la pestaña.
 */
import { Tarjeta } from '@/components';

import { SECCIONES_APRENDE, irASeccion } from './indice';
import { AjusteUmbrales } from './secciones/AjusteUmbrales';
import { AvanceVentanas } from './secciones/AvanceVentanas';
import { BacktestSinFuturo } from './secciones/BacktestSinFuturo';
import { BetaRecalibrado } from './secciones/BetaRecalibrado';
import { CuandoNoAplica } from './secciones/CuandoNoAplica';
import { EngleGranger } from './secciones/EngleGranger';
import { Fundamentos } from './secciones/Fundamentos';
import { Glosario } from './secciones/Glosario';
import { Metricas } from './secciones/Metricas';
import { PnLCostes } from './secciones/PnLCostes';
import { ProcesoOU } from './secciones/ProcesoOU';
import { PruebasMultiples } from './secciones/PruebasMultiples';
import { RaicesUnitarias } from './secciones/RaicesUnitarias';
import { RankingUniverso } from './secciones/RankingUniverso';
import { SpreadHedge } from './secciones/SpreadHedge';
import { ZScoreReglas } from './secciones/ZScoreReglas';

const ID_INDICE = 'aprende-indice';

export default function Aprende() {
  return (
    <>
      <div id={ID_INDICE} tabIndex={-1} className="scroll-mt-4">
        <Tarjeta titulo="Recorrido: del dato al resultado y a sus límites">
          <p className="mb-3 text-sm text-tinta-suave">
            Cada tema empieza por la intuición, sigue con la fórmula y termina con un ejemplo con
            números. Puedes leerlo en orden o saltar a un tema.
          </p>
          <nav aria-label="Índice de temas">
            <ol className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3" data-testid="indice-aprende">
              {SECCIONES_APRENDE.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => irASeccion(s.id)}
                    className="flex w-full flex-col rounded-md border border-borde bg-superficie px-3 py-2 text-left text-sm hover:border-acento hover:bg-acento-suave"
                  >
                    <span className="font-semibold text-acento">
                      {i + 1}. {s.titulo}
                    </span>
                    <span className="text-xs text-tinta-suave">{s.resumen}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </Tarjeta>
      </div>

      <Fundamentos />
      <RaicesUnitarias />
      <EngleGranger />
      <PruebasMultiples />
      <SpreadHedge />
      <ProcesoOU />
      <ZScoreReglas />
      <BacktestSinFuturo />
      <PnLCostes />
      <Metricas />
      <RankingUniverso />
      <AvanceVentanas />
      <BetaRecalibrado />
      <AjusteUmbrales />
      <CuandoNoAplica />
      <Glosario />

      <div className="flex justify-end">
        <button
          type="button"
          className="text-sm text-acento underline"
          onClick={() => irASeccion(ID_INDICE)}
        >
          Volver al índice
        </button>
      </div>
    </>
  );
}
