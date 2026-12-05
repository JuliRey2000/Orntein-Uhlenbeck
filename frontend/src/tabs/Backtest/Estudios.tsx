/**
 * «Estudio y prueba fuera de muestra» (decisiones F24–F27 y F44): crear un estudio
 * (congela las instantáneas de datos y la división), ver los estudios guardados, abrir
 * uno, eliminarlo (con confirmación) y trabajar con el estudio abierto (EstudioActivo).
 */
import { useEffect, useState } from 'react';

import type { StudySummaryOut } from '@/api';
import {
  Aviso,
  Boton,
  Cargando,
  CampoTexto,
  DialogoConfirmacion,
  EtiquetaSintetico,
  MensajeError,
  TablaDatos,
  Tarjeta,
} from '@/components';
import { formatFechaHora } from '@/lib/format';
import { selectEtiquetaPar, selectParCompleto, useLab, useOperacion } from '@/store';

import { ErrorReservado } from './ErrorReservado';
import { EstudioActivo } from './EstudioActivo';
import { ParEnLineas } from './ParEnLineas';

function estadoPrueba(e: Pick<StudySummaryOut, 'test_viewed' | 'contaminated'>): string {
  if (e.contaminated) return 'PRUEBA CONTAMINADA';
  if (e.test_viewed) return 'Prueba ejecutada';
  return 'Prueba sin ejecutar (reservada)';
}

export function Estudios({ onAbrirEstudio }: { onAbrirEstudio: (id: string) => void }) {
  const parCompleto = useLab(selectParCompleto);
  const etiquetaPar = useLab(selectEtiquetaPar);
  const estudios = useLab((s) => s.estudios);
  const activo = useLab((s) => s.estudioActivo);
  const cargarEstudios = useLab((s) => s.cargarEstudios);
  const crearEstudio = useLab((s) => s.crearEstudio);
  const eliminarEstudio = useLab((s) => s.eliminarEstudio);
  const limpiarError = useLab((s) => s.limpiarError);
  const lista = useOperacion('estudios');
  const opEstudio = useOperacion('estudio');
  const [nombre, setNombre] = useState('');
  const [aEliminar, setAEliminar] = useState<StudySummaryOut | null>(null);
  const [creando, setCreando] = useState(false);

  useEffect(() => {
    void cargarEstudios();
  }, [cargarEstudios]);

  async function crear() {
    setCreando(true);
    const r = await crearEstudio(nombre.trim());
    setCreando(false);
    if (r) setNombre('');
  }

  async function confirmarEliminar() {
    if (!aEliminar) return;
    const ok = await eliminarEstudio(aEliminar.id);
    if (ok) setAEliminar(null);
  }

  return (
    <div className="space-y-4">
      <Aviso tono="info" titulo="Por qué la prueba se ejecuta una sola vez">
        <p>
          Formación y validación sirven para estimar el modelo y para elegir parámetros. La prueba
          es el único tramo que no influyó en ninguna decisión: solo así mide cómo se habría
          comportado la estrategia con datos nuevos. Si la miras y después cambias los umbrales, los
          costes o el análisis, la habrás usado para decidir y deja de ser fuera de muestra.
        </p>
        <p className="mt-1">
          Por eso la prueba solo existe dentro de un estudio: el estudio congela los datos y las
          fechas de corte, registra cada ejecución y cada cambio, y marca la prueba como
          «contaminada» de forma permanente si cambias algo después de verla. Mientras la prueba de
          un estudio no se haya ejecutado, su periodo no se puede ver fuera de él.
        </p>
      </Aviso>

      <Tarjeta titulo="Crear un estudio con el par y la configuración actuales">
        {parCompleto ? (
          <div className="space-y-3">
            <p className="text-sm">
              Par: <strong>{etiquetaPar}</strong>. Se congelan las instantáneas de datos, la
              división formación/validación/prueba y los parámetros actuales de «5. Estrategia».
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <CampoTexto
                etiqueta="Nombre del estudio (opcional)"
                valor={nombre}
                onCambio={setNombre}
                maxLength={120}
                placeholder="p. ej. Umbrales por defecto"
                className="w-72"
              />
              <Boton
                variante="primario"
                onClick={() => void crear()}
                cargando={creando && opEstudio.cargando}
                data-testid="boton-crear-estudio"
              >
                Crear el estudio
              </Boton>
            </div>
          </div>
        ) : (
          <p className="text-sm text-tinta-suave">
            Primero elige un par en Universo y datos… Un estudio se crea con el par y los parámetros
            que tengas en ese momento.
          </p>
        )}
        <div className="mt-3 space-y-2">
          <MensajeError
            error={opEstudio.error}
            titulo="No se pudo completar la operación con el estudio"
            onCerrar={() => limpiarError('estudio')}
          />
          <ErrorReservado error={opEstudio.error} onAbrirEstudio={onAbrirEstudio} />
        </div>
      </Tarjeta>

      <Tarjeta
        titulo="Estudios guardados"
        acciones={
          <Boton
            tamano="sm"
            variante="sutil"
            onClick={() => void cargarEstudios()}
            cargando={lista.cargando}
          >
            Actualizar
          </Boton>
        }
      >
        <div className="space-y-2">
          {lista.cargando && estudios.length === 0 && <Cargando texto="Cargando estudios…" />}
          <MensajeError
            error={lista.error}
            titulo="No se pudo leer o cambiar la lista de estudios"
            onReintentar={() => void cargarEstudios()}
            onCerrar={() => limpiarError('estudios')}
          />
          <TablaDatos
            titulo="Estudios guardados"
            ocultarTitulo
            filas={estudios}
            claveFila={(e) => e.id}
            densa
            resaltarFila={(e) => e.id === activo?.study.id}
            vacio="Todavía no hay estudios. Crea uno para poder ejecutar la prueba fuera de muestra."
            columnas={[
              {
                clave: 'nombre',
                titulo: 'Nombre',
                valor: (e) => (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {e.name || 'Sin nombre'}
                    {e.synthetic && <EtiquetaSintetico tamano="sm" />}
                  </span>
                ),
              },
              { clave: 'par', titulo: 'Par', valor: (e) => <ParEnLineas simbolos={e.symbols} /> },
              { clave: 'creado', titulo: 'Creado', valor: (e) => formatFechaHora(e.created_at) },
              {
                clave: 'prueba',
                titulo: 'Prueba',
                valor: (e) => (
                  <span className={e.contaminated ? 'font-semibold text-bloqueo' : undefined}>
                    {estadoPrueba(e)}
                  </span>
                ),
              },
              {
                clave: 'acciones',
                titulo: 'Acciones',
                valor: (e) => (
                  <span className="inline-flex gap-1">
                    <Boton
                      tamano="sm"
                      onClick={() => onAbrirEstudio(e.id)}
                      aria-label={`Abrir el estudio ${e.name || e.id}`}
                    >
                      {e.id === activo?.study.id ? 'Abierto' : 'Abrir'}
                    </Boton>
                    <Boton
                      tamano="sm"
                      variante="peligro"
                      onClick={() => setAEliminar(e)}
                      aria-label={`Eliminar el estudio ${e.name || e.id}`}
                    >
                      Eliminar
                    </Boton>
                  </span>
                ),
              },
            ]}
          />
        </div>
      </Tarjeta>

      {activo && <EstudioActivo />}

      {aEliminar && (
        <DialogoConfirmacion
          titulo={`¿Eliminar el estudio «${aEliminar.name || aEliminar.id}»?`}
          textoConfirmar="Eliminar el estudio"
          peligro
          cargando={lista.cargando}
          onConfirmar={() => void confirmarEliminar()}
          onCancelar={() => setAEliminar(null)}
          testId="dialogo-eliminar"
        >
          <p>
            Dejará de aparecer en la lista y no se puede deshacer. Si su prueba no se había
            ejecutado, su periodo de prueba deja de estar reservado.{' '}
            {aEliminar.test_viewed
              ? 'Como su prueba ya se ejecutó, el registro de esas ejecuciones se conserva aparte: un estudio nuevo del mismo par no podrá presentar como «prueba» fechas que ya se vieron.'
              : ''}
          </p>
        </DialogoConfirmacion>
      )}
    </div>
  );
}
