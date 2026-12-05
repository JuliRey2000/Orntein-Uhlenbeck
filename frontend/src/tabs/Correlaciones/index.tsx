/**
 * Pestaña «2. Correlaciones» (sección 3): explorador de relaciones entre series.
 * Separa tres conceptos (correlación, cointegración y aptitud para OU), dibuja las
 * correlaciones de Pearson y Spearman de los log-rendimientos con su n, la correlación
 * móvil, los precios base 100 y la dispersión, y ofrece el filtro exploratorio de
 * correlación (opcional, desactivado por defecto). La correlación nunca prueba la
 * cointegración: el ejemplo SINTÉTICO lado a lado lo muestra.
 */
import { Conceptos } from './Conceptos';
import { EjemploPedagogico } from './EjemploPedagogico';
import { Explorador } from './Explorador';
import { FiltroCorrelacion } from './FiltroCorrelacion';

export default function Correlaciones() {
  return (
    <>
      <Conceptos />
      <Explorador />
      <EjemploPedagogico />
      <FiltroCorrelacion />
    </>
  );
}
