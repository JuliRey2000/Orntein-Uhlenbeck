/** Ayudas de una línea de la pestaña «8. Exportación» (InfoTooltip). */
export const AYUDAS_EXPORTACION = {
  configFijada:
    'Lo que se exporta es la configuración del último análisis o backtest vigente: si cambias un parámetro, hay que volver a analizar.',
  tipoDatos:
    'HISTÓRICO: precios de un proveedor o de un CSV. SINTÉTICO: generados con una semilla; todos sus archivos llevan el prefijo SINTETICO_.',
  hash: 'Huella (SHA-256) de la configuración. Si alguien edita el run_config.json, el hash deja de coincidir y la reproducción se rechaza.',
  version:
    'Versión del código del laboratorio que produjo el análisis; queda registrada para poder explicar diferencias futuras.',
  formacion:
    'Periodo con el que se estiman β, α y el OU y se eligen los parámetros. Sus resultados son dentro de muestra.',
  validacion:
    'Periodo posterior, fuera de muestra, para comprobar los parámetros elegidos en formación.',
  prueba:
    'Último tramo, reservado: solo se ejecuta una vez dentro de un estudio. La exportación del análisis nunca lo incluye.',
  instantanea:
    'Identificador de la copia exacta de los precios guardada en la caché local. Reproducir usa esta copia y nunca vuelve a descargar.',
  excelEs:
    'Marcado: separador «;», coma decimal y marca BOM, para que Excel en español abra los CSV con columnas y tildes correctas. Sin marcar: CSV estándar (separador «,», punto decimal, UTF-8 sin BOM) para Python o R.',
  excelEsEstudio:
    'Formato de los CSV del ZIP del estudio: marcado, para Excel en español («;» y coma decimal); sin marcar, CSV estándar.',
  pruebaEstudio:
    'Si la prueba del estudio ya se ejecutó, su ZIP y su informe la incluyen con la marca de contaminación que guarda el estudio.',
  contaminada:
    'Prueba contaminada: se cambió algo del estudio después de ver la prueba, así que ya no es una evaluación fuera de muestra limpia.',
  archivoReproducir:
    'El run_config.json de un ZIP exportado por el laboratorio (con o sin el prefijo SINTETICO_), sin editar.',
} as const;
