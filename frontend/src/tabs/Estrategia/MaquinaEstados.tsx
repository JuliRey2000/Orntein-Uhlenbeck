/**
 * Máquina de estados (7.5; decisiones S3 y S4), β negativo (7.2) y operación sin ventas
 * en corto (7.4; decisión S9).
 */
import { Aviso, TablaDatos, Tarjeta } from '@/components';
import { formatNumber } from '@/lib/format';
import { useConfigEfectiva, useLab } from '@/store';

interface FilaEstado {
  estado: string;
  significado: string;
  sale: string;
}

const z = (x: number) => formatNumber(x, { decimales: 2, minDecimales: 0 });

export function MaquinaEstados() {
  const { strategy: e } = useConfigEfectiva();
  const beta = useLab((s) => s.analisis?.analysis.hedge?.beta ?? null);
  const hayCripto = useLab(
    (s) => s.series.a?.asset.asset_class === 'cripto' || s.series.b?.asset.asset_class === 'cripto',
  );

  const filas: FilaEstado[] = [
    {
      estado: 'SIN_POSICION',
      significado:
        'No hay posición. Una entrada decidida en t y pendiente de ejecutar en t+1 también se representa aquí (con la orden pendiente).',
      sale: `z > +${z(e.entry_z)} → CORTO_SPREAD · z < −${z(e.entry_z)} → LARGO_SPREAD (al ejecutarse en t+1, si el lado no está bloqueado por el rearme).`,
    },
    {
      estado: 'CORTO_SPREAD',
      significado: 'Spread vendido: corto en A y largo en β·B (con β > 0).',
      sale: `Stop monetario, z ≥ +${z(e.stop_z)}, tiempo máximo o z ≤ +${z(e.exit_z)} → CERRANDO.`,
    },
    {
      estado: 'LARGO_SPREAD',
      significado: 'Spread comprado: largo en A y corto en β·B (con β > 0).',
      sale: `Stop monetario, z ≤ −${z(e.stop_z)}, tiempo máximo o z ≥ −${z(e.exit_z)} → CERRANDO.`,
    },
    {
      estado: 'CERRANDO',
      significado:
        'La salida se decidió con el cierre de t y se ejecuta al cierre de t+1. No se abren entradas.',
      sale: 'Tras un stop → ENFRIAMIENTO; tras el tiempo máximo o la salida normal → SIN_POSICION.',
    },
    {
      estado: 'ENFRIAMIENTO',
      significado: `Solo tras un stop: se ignoran las señales de entrada durante ${formatNumber(e.cooldown_bars)} observaciones.`,
      sale: 'Al terminar el enfriamiento → SIN_POSICION.',
    },
  ];

  return (
    <div className="space-y-4">
      <Tarjeta titulo="Máquina de estados">
        <div className="space-y-2">
          <p className="text-sm text-tinta-suave">
            En cada cierre la estrategia está en uno de cinco estados. Nunca hay dos entradas a la
            vez: con una posición abierta, cerrando o en enfriamiento no se entra.
          </p>
          <p
            className="rounded-md bg-fondo px-3 py-2 font-mono text-xs"
            aria-label="Recorrido típico: sin posición, corto o largo del spread, cerrando, enfriamiento o sin posición"
          >
            SIN_POSICION → CORTO_SPREAD | LARGO_SPREAD → CERRANDO → ENFRIAMIENTO | SIN_POSICION
          </p>
          <TablaDatos
            titulo="Estados y transiciones"
            ocultarTitulo
            filas={filas}
            claveFila={(f) => f.estado}
            densa
            columnas={[
              {
                clave: 'estado',
                titulo: 'Estado',
                valor: (f) => <code className="font-mono text-xs font-semibold">{f.estado}</code>,
              },
              { clave: 'significado', titulo: 'Qué significa', valor: (f) => f.significado },
              { clave: 'sale', titulo: 'Cómo sale de él', valor: (f) => f.sale },
            ]}
          />
        </div>
      </Tarjeta>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Si β es negativo">
          <div className="space-y-2 text-sm">
            <p>
              La pierna B lleva la cantidad <strong>−β·N/P_B</strong>. Con β &gt; 0 tiene el signo
              contrario a A (una pierna larga y otra corta). Con β &lt; 0 tiene el{' '}
              <strong>mismo signo</strong>: comprar el spread es comprar A y comprar B, y venderlo
              es vender las dos. Significa que, en la relación estimada, los dos activos se mueven
              en sentidos opuestos.
            </p>
            {beta !== null && (
              <p className="text-tinta-suave" data-testid="signo-beta">
                En este par β = {formatNumber(beta, { decimales: 4, minDecimales: 2 })}:{' '}
                {beta < 0
                  ? 'las dos piernas van en la misma dirección.'
                  : 'las piernas van en direcciones opuestas.'}
              </p>
            )}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Sin ventas en corto">
          <div className="space-y-2 text-sm">
            <p>
              Las señales que exigen vender en corto alguna pierna se registran como{' '}
              <strong>«señal no ejecutable»</strong> y no se operan: una sola pierna no es una
              estrategia de pares, porque deja de cubrir el riesgo común de los dos activos. Con β
              &gt; 0 ninguna señal es ejecutable (siempre hay una pierna corta); con β &lt; 0,
              comprar el spread (dos largos) sí lo es y venderlo no.
            </p>
            <p className="text-tinta-suave">
              En cripto spot no se puede vender en corto sin pedir prestado: el corto real requiere
              derivados (perpetuos con su coste de financiación), que están fuera de la v1. El
              backtest cobra un préstamo aproximado y lo avisa.
            </p>
            {!e.allow_short && (
              <Aviso tono="advertencia" titulo="Ventas en corto desactivadas">
                {beta !== null && beta > 0
                  ? 'Con β > 0, ninguna señal de este par será ejecutable.'
                  : beta !== null && beta < 0
                    ? 'Con β < 0, solo serán ejecutables las señales de comprar el spread.'
                    : 'Las señales que necesiten una pierna corta se registrarán como no ejecutables.'}
              </Aviso>
            )}
            {hayCripto && (
              <Aviso tono="info">
                Este par tiene una pierna de cripto: su corto requeriría derivados en la práctica.
              </Aviso>
            )}
          </div>
        </Tarjeta>
      </div>
    </div>
  );
}
