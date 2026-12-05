import { TablaDatos } from '@/components';
import { formatEntero } from '@/lib/format';

import { Cuidado, Ecuaciones, Ejemplo, Intuicion, Tema } from '../Bloques';
import { division, minimoComunes } from '../ejemplos';
import { SeccionAprende } from '../SeccionAprende';
import { useGlosario } from '../useGlosario';

const USOS = [
  {
    segmento: 'Formación (60 %)',
    uso: 'Selección del par, α, β y parámetros del OU. Su backtest es solo ilustrativo (dentro de muestra).',
  },
  {
    segmento: 'Validación (20 %)',
    uso: 'Ajustar los umbrales de la estrategia, fuera de muestra.',
  },
  {
    segmento: 'Prueba (20 %)',
    uso: 'Se ejecuta una sola vez, dentro de un estudio, con la configuración congelada.',
  },
] as const;

const DIAS = [
  {
    dia: 'Lunes (t)',
    ocurre:
      'Cierre: z = 2,15 > 2 → se decide vender el spread. El nocional se fija con el capital del lunes.',
  },
  {
    dia: 'Martes (t+1)',
    ocurre:
      'Se ejecuta al cierre del martes; las cantidades se calculan con los precios del martes.',
  },
  {
    dia: 'Miércoles',
    ocurre:
      'El PnL de la posición empieza a acumularse (precio del miércoles − precio del martes).',
  },
] as const;

export function BacktestSinFuturo() {
  const { glosario } = useGlosario();
  const d = division(1500);
  const minimo = minimoComunes(500);

  return (
    <SeccionAprende
      id="aprende-backtest"
      descripcion="Un backtest solo informa si en cada fecha usa exclusivamente lo que se sabía en esa fecha. Tres reglas lo garantizan."
    >
      <Tema titulo="División cronológica 60/20/20">
        <Intuicion>
          <p>
            Si se eligen el par, sus parámetros y los umbrales mirando el mismo tramo en que se
            evalúa, el resultado se parece a un examen con las respuestas a la vista. Por eso la
            muestra se divide en orden cronológico y cada tramo tiene un solo uso.
          </p>
        </Intuicion>
        <TablaDatos
          titulo="Segmentos y para qué se usa cada uno"
          densa
          filas={USOS}
          claveFila={(f) => f.segmento}
          columnas={[
            {
              clave: 's',
              titulo: 'Segmento',
              valor: (f) => <strong>{f.segmento}</strong>,
              className: 'whitespace-nowrap',
            },
            { clave: 'u', titulo: 'Uso', valor: (f) => f.uso, className: 'min-w-[16rem]' },
          ]}
        />
        <Ecuaciones
          formulas={[
            {
              tex: 'n_{\\text{form}} = \\lfloor 0{,}6\\,n \\rfloor,\\quad n_{\\text{val}} = \\lfloor 0{,}2\\,n \\rfloor,\\quad n_{\\text{prueba}} = n - n_{\\text{form}} - n_{\\text{val}}',
            },
          ]}
        />
        <Ejemplo>
          <p>
            Con {formatEntero(1500)} observaciones comunes: formación {formatEntero(d.formacion)},
            validación {formatEntero(d.validacion)} y prueba {formatEntero(d.prueba)}. Para tener
            las 500 observaciones mínimas de formación hacen falta al menos {formatEntero(minimo)}{' '}
            observaciones comunes (⌊0,6 · {formatEntero(minimo)}⌋ = 500). Cada segmento se simula
            por separado, sin posición inicial y con el capital inicial.
          </p>
        </Ejemplo>
      </Tema>

      <Tema titulo="Convención de ejecución t → t+1">
        <Intuicion>
          <p>
            {glosario?.execution_convention ??
              'La señal se calcula con el cierre de t y se ejecuta al cierre de t+1.'}{' '}
            Para calcular z_t hace falta el cierre de t, y cuando se conoce la subasta de cierre ya
            terminó: operar a ese mismo cierre usaría información que en la práctica no se tenía.
          </p>
        </Intuicion>
        <Ejemplo titulo="una semana">
          <TablaDatos
            titulo="Qué ocurre cada día"
            densa
            filas={DIAS}
            claveFila={(f) => f.dia}
            columnas={[
              {
                clave: 'd',
                titulo: 'Día',
                valor: (f) => <strong>{f.dia}</strong>,
                className: 'whitespace-nowrap',
              },
              {
                clave: 'o',
                titulo: 'Qué ocurre',
                valor: (f) => f.ocurre,
                className: 'min-w-[16rem]',
              },
            ]}
          />
          <p>
            Una prueba automática verifica que modificar los precios posteriores a t no cambia
            señales, posiciones ni PnL hasta t.
          </p>
        </Ejemplo>
      </Tema>

      <Tema titulo="Prueba única y prueba contaminada">
        <Intuicion>
          <p>
            La prueba solo es una evaluación fuera de muestra la primera vez. Si después de verla se
            cambian los umbrales u otros parámetros, ya se eligieron mirándola: el resultado queda
            marcado como <strong>prueba contaminada</strong> de forma permanente. Por eso el
            laboratorio solo ejecuta la prueba dentro de un estudio, una vez, con la configuración
            congelada (instantáneas de datos y fechas de corte), y guarda el registro en el
            servidor.
          </p>
        </Intuicion>
        <Cuidado>
          <p>
            Fuera de un estudio, el periodo de prueba se muestra como reservado y sus datos no se
            dibujan ni se exportan. Tampoco se rellenan fechas sin precio: un hueco no crea días ni
            transiciones ficticias.
          </p>
        </Cuidado>
      </Tema>
    </SeccionAprende>
  );
}
