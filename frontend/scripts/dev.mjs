// Desarrollo: arranca a la vez la API (uvicorn con recarga automática) y la interfaz (Vite con
// el proxy /api hacia esa API), en primer plano y con la salida de ambos. Ctrl+C para las dos;
// si una de ellas termina (p. ej. el puerto está ocupado), se para también la otra.
//
//   make dev                                   (Linux, macOS, Git Bash o WSL)
//   node frontend/scripts/dev.mjs              (cualquier sistema, también PowerShell)
//   node frontend/scripts/dev.mjs --python .venv/bin/python --port 8000 --web-port 5173
//
// Opciones: --python (por defecto la variable PYTHON o «python»), --host (127.0.0.1),
// --port (puerto de la API, 8000) y --web-port (puerto de Vite, 5173). La interfaz queda en
// http://localhost:<web-port> y la documentación de la API en http://<host>:<port>/docs.
import {
  BACKEND,
  FRONTEND,
  arrancar,
  esperarUrl,
  leerOpciones,
  parar,
  pararAlSalir,
  python,
  scriptDe,
} from './procesos.mjs';

const { opciones } = leerOpciones(process.argv.slice(2));
const texto = (/** @type {string} */ clave, /** @type {string} */ defecto) => {
  const v = opciones[clave];
  return typeof v === 'string' && v ? v : defecto;
};
const host = texto('host', '127.0.0.1');
const puertoApi = texto('port', '8000');
const puertoWeb = texto('web-port', '5173');
const urlApi = `http://${host}:${puertoApi}`;

pararAlSalir();

// Un solo proceso de uvicorn (decisión F1); --reload vigila solo el código del paquete.
const api = arrancar(
  'api',
  python(opciones),
  [
    '-m',
    'uvicorn',
    'mrlab.api.main:app',
    '--reload',
    '--reload-dir',
    'src',
    '--host',
    host,
    '--port',
    puertoApi,
  ],
  { cwd: BACKEND },
);
const web = arrancar(
  'web',
  process.execPath,
  [scriptDe('vite/bin/vite.js'), '--port', puertoWeb, '--strictPort'],
  { cwd: FRONTEND, env: { MRLAB_API_TARGET: urlApi } },
);

for (const [nombre, hijo, otro] of /** @type {const} */ ([
  ['La API', api, web],
  ['Vite', web, api],
])) {
  hijo.on('exit', (codigo) => {
    console.error(
      `\n${nombre} terminó (código ${codigo ?? 'sin código'}); se para también el otro proceso.`,
    );
    parar(otro);
    process.exitCode = codigo === 0 || codigo === null ? 1 : codigo;
  });
}

try {
  await esperarUrl(`${urlApi}/api/health`, { proceso: api, nombre: 'La API', segundos: 120 });
  await esperarUrl(`http://localhost:${puertoWeb}/api/health`, {
    proceso: web,
    nombre: 'Vite',
    segundos: 60,
  });
  console.log(
    `\nLaboratorio listo:\n  Interfaz:       http://localhost:${puertoWeb}\n` +
      `  API:            ${urlApi}/api/health\n  Documentación:  ${urlApi}/docs\n` +
      'Pulsa Ctrl+C para parar los dos procesos.\n',
  );
} catch (e) {
  console.error(`\n${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
