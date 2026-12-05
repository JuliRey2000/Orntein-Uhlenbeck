/**
 * Descargas de archivos (ZIP de exportación, run_config.json, informes).
 *
 * La API indica el nombre en `Content-Disposition` (p. ej.
 * `attachment; filename="SINTETICO_KO_PEP.zip"; filename*=UTF-8''...`): se usa tal
 * cual (con el prefijo SINTETICO_ si aplica) y solo se limpia de caracteres que
 * no pueden ir en un nombre de archivo.
 */

/** Archivo recibido de la API, listo para guardar. */
export interface Descarga {
  blob: Blob;
  /** Nombre de archivo (de Content-Disposition o el valor por defecto). */
  nombre: string;
  /** Tipo MIME (p. ej. application/zip). */
  tipo: string;
}

/**
 * Extrae el nombre de archivo de una cabecera Content-Disposition.
 * Prefiere `filename*` (RFC 5987, UTF-8) sobre `filename`. Devuelve `porDefecto`
 * si la cabecera falta o no trae nombre.
 */
export function nombreDesdeContentDisposition(
  cabecera: string | null | undefined,
  porDefecto: string,
): string {
  if (!cabecera) return porDefecto;
  const extendido = /filename\*\s*=\s*([^;]+)/i.exec(cabecera);
  if (extendido?.[1]) {
    const valor = extendido[1].trim().replace(/^"(.*)"$/, '$1');
    const partes = /^([\w-]+)'[^']*'(.*)$/.exec(valor);
    const codificado = partes?.[2] ?? valor;
    try {
      const nombre = limpiarNombre(decodeURIComponent(codificado));
      if (nombre) return nombre;
    } catch {
      // Codificación inválida: se intenta con filename.
    }
  }
  const entreComillas = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(cabecera);
  if (entreComillas?.[1] !== undefined) {
    const nombre = limpiarNombre(entreComillas[1].replace(/\\(.)/g, '$1'));
    if (nombre) return nombre;
  }
  const simple = /filename\s*=\s*([^;\s]+)/i.exec(cabecera);
  if (simple?.[1]) {
    const nombre = limpiarNombre(simple[1]);
    if (nombre) return nombre;
  }
  return porDefecto;
}

/** Quita rutas, caracteres de control y los reservados por Windows. */
export function limpiarNombre(nombre: string): string {
  const base = nombre.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim();
}

/** Construye una Descarga a partir de la respuesta HTTP y su cuerpo. */
export function descargaDesdeRespuesta(
  blob: Blob,
  respuesta: Response,
  porDefecto: string,
): Descarga {
  return {
    blob,
    nombre: nombreDesdeContentDisposition(respuesta.headers.get('Content-Disposition'), porDefecto),
    tipo: respuesta.headers.get('Content-Type') ?? (blob.type || 'application/octet-stream'),
  };
}

/** Guarda la descarga en el equipo del usuario (diálogo/descarga del navegador). */
export function guardarDescarga(descarga: Descarga): void {
  const url = URL.createObjectURL(descarga.blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = descarga.nombre;
  enlace.rel = 'noopener';
  enlace.style.display = 'none';
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  // Se libera después de que el navegador haya empezado la descarga.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Descarga un texto generado en el navegador (p. ej. run_config.json). */
export function guardarTexto(contenido: string, nombre: string, tipo = 'application/json'): void {
  const blob = new Blob([contenido], { type: `${tipo};charset=utf-8` });
  guardarDescarga({ blob, nombre: limpiarNombre(nombre) || 'archivo', tipo });
}
