import { useEffect, useState } from 'react';

import { api, guardarDescarga, type StudySummaryOut } from '@/api';
import {
  Boton,
  Cargando,
  Casilla,
  EstadoVacio,
  EtiquetaSintetico,
  MensajeError,
  TablaDatos,
} from '@/components';
import { formatFecha } from '@/lib/format';
import { useAccion, useInforme } from '@/lib/useAccion';
import { useLab, useOperacion, useShallow } from '@/store';

import { formatTamano } from './archivos';
import { EnlacesInforme } from './EnlacesInforme';
import { AYUDAS_EXPORTACION } from './textos';

type Tipo = 'zip' | 'informe';

/** Lista de estudios guardados con su ZIP y su informe (incluyen la prueba solo si se ejecutó). */
export function EstudiosExportables() {
  const { estudios, cargarEstudios } = useLab(
    useShallow((s) => ({ estudios: s.estudios, cargarEstudios: s.cargarEstudios })),
  );
  const op = useOperacion('estudios');
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  const [excelEs, setExcelEs] = useState(false);
  const [enCurso, setEnCurso] = useState<{ id: string; tipo: Tipo } | null>(null);
  const [ultimo, setUltimo] = useState<string | null>(null);
  const { informe, poner } = useInforme();

  useEffect(() => {
    void cargarEstudios().then(() => setCargadoUnaVez(true));
  }, [cargarEstudios]);

  const accion = useAccion(async (signal, estudio: StudySummaryOut, tipo: Tipo, excel: boolean) =>
    tipo === 'zip'
      ? api.exportarEstudio(estudio.id, excel, { signal })
      : api.informeEstudio(estudio.id, { signal }),
  );

  const ejecutar = async (estudio: StudySummaryOut, tipo: Tipo) => {
    setEnCurso({ id: estudio.id, tipo });
    setUltimo(null);
    const d = await accion.ejecutar(estudio, tipo, excelEs);
    setEnCurso(null);
    if (!d) return;
    if (tipo === 'zip') {
      guardarDescarga(d);
      setUltimo(`${d.nombre} (${formatTamano(d.blob.size)})`);
    } else {
      poner(d, estudio.id);
    }
  };

  const estudioInforme = informe ? estudios.find((e) => e.id === informe.clave) : undefined;

  if (estudios.length === 0) {
    if (op.error) {
      return (
        <MensajeError
          error={op.error}
          titulo="No se pudieron cargar los estudios"
          onReintentar={() => void cargarEstudios()}
        />
      );
    }
    if (!cargadoUnaVez || op.cargando) return <Cargando texto="Cargando los estudios guardados…" />;
    return (
      <EstadoVacio
        titulo="Todavía no hay estudios guardados"
        pestana="backtest"
        textoAccion="Ir a 6. Backtest y riesgo"
      >
        Un estudio congela la configuración (instantáneas y fechas de corte) y es el único lugar
        donde se ejecuta el periodo de prueba, una sola vez. Cuando guardes uno, aquí podrás
        descargar su ZIP y su informe.
      </EstadoVacio>
    );
  }

  return (
    <div className="space-y-3" data-testid="estudios-exportables">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Casilla
          etiqueta="CSV para Excel en español"
          marcada={excelEs}
          onCambio={setExcelEs}
          ayuda={AYUDAS_EXPORTACION.excelEsEstudio}
        />
        <Boton
          variante="sutil"
          tamano="sm"
          cargando={op.cargando}
          onClick={() => void cargarEstudios()}
        >
          Actualizar la lista
        </Boton>
      </div>
      <MensajeError
        error={op.error}
        titulo="No se pudo actualizar la lista de estudios"
        onReintentar={() => void cargarEstudios()}
      />
      <TablaDatos<StudySummaryOut>
        titulo="Estudios guardados en este servidor"
        filas={estudios}
        claveFila={(e) => e.id}
        maxFilas={10}
        columnas={[
          {
            clave: 'nombre',
            titulo: 'Estudio',
            valor: (e) => (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">{e.name || `Estudio ${e.id.slice(0, 8)}`}</span>
                {e.synthetic && <EtiquetaSintetico />}
              </span>
            ),
          },
          { clave: 'par', titulo: 'Series', valor: (e) => e.symbols.join(' / ') },
          { clave: 'creado', titulo: 'Creado', valor: (e) => formatFecha(e.created_at) },
          {
            clave: 'prueba',
            titulo: 'Prueba',
            ayuda: AYUDAS_EXPORTACION.pruebaEstudio,
            valor: (e) =>
              !e.test_viewed ? (
                'No ejecutada (no se incluye)'
              ) : e.contaminated ? (
                <span
                  className="font-semibold text-advertencia"
                  title={AYUDAS_EXPORTACION.contaminada}
                >
                  <span aria-hidden="true">⚠️</span> Ejecutada, contaminada
                </span>
              ) : (
                'Ejecutada (se incluye)'
              ),
          },
          {
            clave: 'acciones',
            titulo: 'Descargas',
            valor: (e) => {
              const nombre = e.name || e.id.slice(0, 8);
              return (
                <span className="flex flex-wrap gap-1.5">
                  <Boton
                    tamano="sm"
                    variante="secundario"
                    cargando={enCurso?.id === e.id && enCurso.tipo === 'zip'}
                    disabled={enCurso !== null}
                    aria-label={`Descargar el ZIP del estudio ${nombre}`}
                    onClick={() => void ejecutar(e, 'zip')}
                  >
                    ZIP
                  </Boton>
                  <Boton
                    tamano="sm"
                    variante="secundario"
                    cargando={enCurso?.id === e.id && enCurso.tipo === 'informe'}
                    disabled={enCurso !== null}
                    aria-label={`Generar el informe HTML del estudio ${nombre}`}
                    onClick={() => void ejecutar(e, 'informe')}
                  >
                    Informe
                  </Boton>
                </span>
              );
            },
          },
        ]}
      />
      <MensajeError
        error={accion.error}
        titulo="No se pudo descargar el archivo del estudio"
        onCerrar={accion.limpiarError}
      />
      {ultimo && (
        <p role="status" className="text-sm text-evidencia" data-testid="zip-estudio-descargado">
          <span aria-hidden="true">✅</span> ZIP del estudio descargado: {ultimo}.
        </p>
      )}
      {informe && (
        <EnlacesInforme
          informe={informe}
          titulo={`Informe del estudio ${estudioInforme?.name || informe.clave.slice(0, 8)} listo`}
          sintetico={estudioInforme?.synthetic ?? false}
        />
      )}
      <p className="text-sm text-tinta-suave">
        Exportar un estudio no ejecuta su prueba: el ZIP y el informe la incluyen solo si ya se
        ejecutó en ese estudio, con la marca de contaminación que guarda el servidor. El ZIP del
        estudio es el mismo que se obtiene al reproducir su run_config.json con la prueba.
      </p>
    </div>
  );
}
