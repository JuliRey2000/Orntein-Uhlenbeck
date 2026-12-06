/**
 * Pestaña «8. Exportación» (sección 15 de la especificación).
 *
 * - ZIP del análisis actual (`POST /api/export`) con la configuración FIJADA del store, con la
 *   opción «CSV para Excel en español»; informe HTML (`POST /api/report`) para abrir o guardar;
 *   run_config.json para reproducir.
 * - Qué contiene cada archivo y cómo se distinguen los datos sintéticos (prefijo SINTETICO_).
 * - ZIP e informe de los estudios guardados (`GET /api/studies/{id}/export|report`).
 * - Resultados de la fase 4: ZIP de los rankings que el servidor aún guarda, ZIP del avance por
 *   ventanas de la configuración fijada, procedencia de la rejilla y `ARCHIVOS_FASE4`.
 * - Reproducir un run_config.json subido (`POST /api/runs/replay` y `/replay/json`), solo con
 *   la caché local.
 *
 * Nunca envía include_test: la prueba solo sale de un estudio.
 */
import { Seccion } from '@/components';
import { selectEsSintetico, useLab } from '@/store';

import { configSintetica } from './archivos';
import { ContenidoArchivos } from './ContenidoArchivos';
import { EstudiosExportables } from './EstudiosExportables';
import { ExportarAnalisis } from './ExportarAnalisis';
import { Reproducir } from './Reproducir';
import { ResultadosFase4 } from './ResultadosFase4';

export default function Exportacion() {
  const configFijada = useLab((s) => s.configFijada);
  const parSintetico = useLab(selectEsSintetico);
  const sintetico = configFijada ? configSintetica(configFijada) : parSintetico;

  return (
    <>
      <Seccion
        titulo="Exportar el análisis actual"
        descripcion="Un ZIP con todo lo necesario para revisar el análisis fuera del laboratorio y repetirlo exactamente: operaciones, serie diaria, pruebas estadísticas, informe, configuración y un LEEME. Solo formación y validación."
      >
        <ExportarAnalisis />
      </Seccion>

      <Seccion
        titulo="Qué contiene cada archivo"
        descripcion="Los mismos seis archivos en el ZIP del análisis, en el de un estudio y en el de una reproducción."
      >
        <ContenidoArchivos sintetico={sintetico} />
      </Seccion>

      <Seccion
        titulo="Estudios guardados"
        descripcion="Un estudio congela la configuración y es el único sitio donde se ejecuta la prueba. Su ZIP y su informe la incluyen solo si ya se ejecutó."
      >
        <EstudiosExportables />
      </Seccion>

      <Seccion
        id="exportacion-fase4"
        titulo="Resultados de ranking, avance y rejilla"
        descripcion="El ranking del universo y el avance por ventanas tienen su propio ZIP, con el mismo formato que el de un par; la rejilla de umbrales no, porque su procedencia viaja en run_config.json. Ninguno usa la prueba."
      >
        <ResultadosFase4 />
      </Seccion>

      <Seccion
        titulo="Reproducir un run_config.json"
        descripcion="Repite un análisis exportado con exactamente los mismos precios (las instantáneas de la caché local), los mismos parámetros y la misma división."
      >
        <Reproducir />
      </Seccion>
    </>
  );
}
