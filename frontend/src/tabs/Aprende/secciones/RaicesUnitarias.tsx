import { EstadoPar, TablaDatos } from '@/components';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { SeccionAprende } from '../SeccionAprende';
import { useGlosario } from '../useGlosario';

interface FilaClasificacion {
  clave: string;
  adfNiveles: string;
  kpssNiveles: string;
  adfDif: string;
  kpssDif: string;
}

const CLASIFICACION: readonly FilaClasificacion[] = [
  {
    clave: 'compatible_I1',
    adfNiveles: 'No rechaza',
    kpssNiveles: 'Rechaza',
    adfDif: 'Rechaza',
    kpssDif: 'No rechaza',
  },
  {
    clave: 'posiblemente_estacionaria',
    adfNiveles: 'Rechaza',
    kpssNiveles: 'No rechaza',
    adfDif: 'Cualquiera',
    kpssDif: 'Cualquiera',
  },
  {
    clave: 'ambiguo',
    adfNiveles: 'Cualquier otra combinación',
    kpssNiveles: '',
    adfDif: '',
    kpssDif: '',
  },
];

const ETIQUETAS_POR_DEFECTO: Record<string, string> = {
  compatible_I1: 'Compatible con I(1)',
  posiblemente_estacionaria: 'Posiblemente estacionaria',
  ambiguo: 'Resultado ambiguo',
};

export function RaicesUnitarias() {
  const { glosario } = useGlosario();
  const etiqueta = (clave: string) =>
    glosario?.integration_labels[clave] ?? ETIQUETAS_POR_DEFECTO[clave] ?? clave;

  return (
    <SeccionAprende
      id="aprende-raices"
      descripcion="Engle–Granger supone que cada precio es I(1). Si una serie ya fuera estacionaria, su resultado sería engañoso: por eso se comprueba antes."
    >
      <Tema titulo="Series I(0) e I(1)">
        <Intuicion>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>I(0), estacionaria:</strong> fluctúa alrededor de un nivel fijo con una
              dispersión estable; los choques se desvanecen. Ejemplos: los rendimientos diarios, el
              spread de un par cointegrado.
            </li>
            <li>
              <strong>I(1), integrada de orden 1:</strong> no tiene un nivel al que volver; los
              choques son permanentes y la dispersión crece con el tiempo. Sus primeras diferencias
              sí son I(0). Ejemplo típico: los log-precios.
            </li>
            <li>
              <strong>Cointegración:</strong> dos series I(1) con una combinación lineal I(0).
            </li>
          </ul>
        </Intuicion>
        <Ecuaciones
          formulas={[
            { tex: 'x_t = c + b\\,x_{t-1} + e_t' },
            {
              tex: '\\Delta x_t = c + \\gamma\\,x_{t-1} + e_t,\\qquad \\gamma = b - 1',
              etiqueta:
                'Delta x sub t igual a c más gamma por x sub t menos 1, con gamma igual a b menos 1',
            },
          ]}
        >
          <p>
            b = 1 es un paseo aleatorio (raíz unitaria, I(1)); |b| &lt; 1 es estacionaria. Preguntar
            «¿hay raíz unitaria?» es preguntar «¿γ = 0?».
          </p>
        </Ecuaciones>
      </Tema>

      <Tema titulo="Dos pruebas con hipótesis opuestas">
        <Intuicion>
          <p>
            <strong>ADF</strong> parte de «no estacionaria» y busca evidencia de lo contrario.{' '}
            <strong>KPSS</strong> parte de «estacionaria». Con pocos datos, ADF suele no rechazar
            aunque la serie sea estacionaria (tiene poca potencia); si las dos apuntan a lo mismo,
            la conclusión es más sólida.
          </p>
        </Intuicion>
        <Ecuaciones
          formulas={[
            {
              tex: '\\text{ADF: } \\Delta x_t = c + \\gamma\\,x_{t-1} + \\sum_{j=1}^{p}\\varphi_j\\,\\Delta x_{t-j} + e_t,\\quad H_0:\\gamma = 0,\\quad \\tau = \\hat\\gamma / \\mathrm{EE}(\\hat\\gamma)',
            },
            {
              tex: '\\text{KPSS: } \\eta = \\frac{1}{n^2}\\sum_t S_t^2 \\big/ \\hat\\sigma^2_{LP},\\quad S_t = \\sum_{s \\le t}(x_s - \\bar x),\\quad H_0: \\text{estacionaria}',
            },
          ]}
        >
          <p>
            En ADF, τ no sigue una t de Student: con constante, el valor crítico al 5 % es ≈ −2,86
            (una t unilateral sería −1,65). Los rezagos p se eligen por AIC (máximo 12). La tabla de
            KPSS solo permite interpolar el p-value entre 0,01 y 0,10: fuera de ese rango se informa
            «&lt; 0,01» o «&gt; 0,10».
          </p>
        </Ecuaciones>
        <TablaDatos<FilaClasificacion>
          titulo="Interpretación combinada (solo con la muestra de formación)"
          densa
          filas={CLASIFICACION}
          claveFila={(f) => f.clave}
          columnas={[
            { clave: 'adfn', titulo: 'Niveles: ADF', valor: (f) => f.adfNiveles },
            { clave: 'kpssn', titulo: 'Niveles: KPSS', valor: (f) => f.kpssNiveles },
            { clave: 'adfd', titulo: 'Diferencias: ADF', valor: (f) => f.adfDif },
            { clave: 'kpssd', titulo: 'Diferencias: KPSS', valor: (f) => f.kpssDif },
            {
              clave: 'clase',
              titulo: 'Clasificación',
              valor: (f) => <strong>{etiqueta(f.clave)}</strong>,
            },
          ]}
        />
        <Ejemplo titulo="una acción típica (valores ilustrativos)">
          <p>
            En niveles, ADF p = 0,41 (no rechaza) y KPSS p &lt; 0,01 (rechaza); en diferencias, ADF
            p &lt; 0,0001 (rechaza) y KPSS p &gt; 0,10 (no rechaza). Clasificación:{' '}
            <strong>{etiqueta('compatible_I1')}</strong>.
          </p>
        </Ejemplo>
        <Cuidado>
          <p>
            «No rechazar» no es «aceptar». Si alguna de las dos series no es compatible con I(1), el
            par queda en <EstadoPar estado="supuestos_dudosos" compacto />: Engle–Granger no está
            diseñado para ese caso.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
