// Pruebas de navegador de extremo a extremo SIN INTERNET (criterio de la fase 3).
//
//   make e2e                       → compila la interfaz, arranca la API y `vite preview`
//                                    y ejecuta e2e/flujo-completo.e2e.ts
//   make e2e-todo                  → además arranca `vite` (desarrollo) y ejecuta TODAS las
//                                    pruebas de navegador (las de cada pestaña usan
//                                    window.__lab, que solo existe en desarrollo)
//   node frontend/scripts/e2e.mjs [--todas] [--sin-build] [--python RUTA] [-- args de Playwright]
//
// Cada ejecución usa una carpeta de datos temporal y nueva (caché y estudios vacíos), que se
// borra al terminar (E2E_DATA_DIR para usar otra, que no se borra). Puertos: E2E_API_PORT
// (8765), E2E_WEB_PORT (4173, vista previa) y E2E_DEV_PORT (5179, desarrollo). Las capturas
// se guardan si se define E2E_CAPTURAS. Necesita Chromium para Playwright
// (`npx playwright install chromium` la primera vez).
//
// Vite 8 se niega a arrancar un segundo proceso del mismo comando en el mismo proyecto
// («Found another Vite dev process…»). Las pruebas pasan --bypass-lock (decisión G100) para
// poder ejecutarse con `make dev` o `npm run preview` abiertos en otros puertos, y los
// errores de Vite (stderr) se muestran siempre.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  BACKEND,
  FRONTEND,
  arrancar,
  esperarUrl,
  leerOpciones,
  pararAlSalir,
  pararTodos,
  python,
  scriptDe,
} from './procesos.mjs';

const { opciones, resto } = leerOpciones(process.argv.slice(2));
const todas = opciones['todas'] === true;
const puertoApi = process.env.E2E_API_PORT ?? '8765';
const puertoWeb = process.env.E2E_WEB_PORT ?? '4173';
const puertoDev = process.env.E2E_DEV_PORT ?? '5179';
const urlApi = `http://127.0.0.1:${puertoApi}`;

const datosPropios = process.env.E2E_DATA_DIR;
const datos = datosPropios ?? mkdtempSync(path.join(os.tmpdir(), 'mrlab-e2e-'));
pararAlSalir(() => {
  if (!datosPropios) rmSync(datos, { recursive: true, force: true });
});

/**
 * Ejecuta un proceso en primer plano y espera a que termine (código de salida). Es asíncrono
 * a propósito: con spawnSync, Node dejaría de leer la salida de la API mientras dura
 * Playwright; al llenarse ese búfer, uvicorn se bloquearía al escribir su registro y la API
 * dejaría de responder a mitad de las pruebas.
 *
 * @param {string} orden
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {Promise<number>}
 */
function ejecutar(orden, args, env = {}) {
  return new Promise((resolver) => {
    const hijo = spawn(orden, args, {
      cwd: FRONTEND,
      stdio: 'inherit',
      env: { ...process.env, ...env },
    });
    hijo.on('error', (e) => {
      console.error(e.message);
      resolver(1);
    });
    hijo.on('exit', (codigo) => resolver(codigo ?? 1));
  });
}

function playwright(/** @type {string} */ base, /** @type {string[]} */ args) {
  console.log(`\n▶ Playwright contra ${base}: ${args.join(' ') || 'todas las pruebas'}\n`);
  return ejecutar(
    process.execPath,
    [scriptDe('@playwright/test/cli.js'), 'test', ...args, ...resto],
    {
      E2E_BASE_URL: base,
    },
  );
}

async function principal() {
  if (opciones['sin-build'] !== true) {
    console.log('▶ Compilando la interfaz (npm run build)…');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const codigo = spawnSync(npm, ['run', 'build'], {
      cwd: FRONTEND,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    }).status;
    if (codigo !== 0) return codigo ?? 1;
  }

  const origenes = [puertoWeb, puertoDev]
    .map((p) => `http://localhost:${p},http://127.0.0.1:${p}`)
    .join(',');
  const api = arrancar(
    'api',
    python(opciones),
    [
      '-m',
      'uvicorn',
      'mrlab.api.main:app',
      '--host',
      '127.0.0.1',
      '--port',
      puertoApi,
      '--workers',
      '1',
      // Sin una línea por petición: la salida de las pruebas queda legible (los avisos y
      // errores de la API sí se muestran).
      '--no-access-log',
    ],
    {
      cwd: BACKEND,
      env: { MRLAB_DATA_DIR: datos, MRLAB_CORS_ORIGINS: origenes, MRLAB_LOG_LEVEL: 'WARNING' },
    },
  );
  await esperarUrl(`${urlApi}/api/health`, { proceso: api, nombre: 'La API', segundos: 120 });

  const preview = arrancar(
    'preview',
    process.execPath,
    [
      scriptDe('vite/bin/vite.js'),
      'preview',
      '--port',
      puertoWeb,
      '--strictPort',
      '--host',
      '127.0.0.1',
      '--bypass-lock',
    ],
    { env: { MRLAB_API_TARGET: urlApi } },
  );
  await esperarUrl(`http://127.0.0.1:${puertoWeb}/api/health`, {
    proceso: preview,
    nombre: 'vite preview',
  });
  let codigo = await playwright(`http://localhost:${puertoWeb}`, ['e2e/flujo-completo.e2e.ts']);

  if (todas && codigo === 0) {
    const dev = arrancar(
      'dev',
      process.execPath,
      [
        scriptDe('vite/bin/vite.js'),
        '--port',
        puertoDev,
        '--strictPort',
        '--host',
        '127.0.0.1',
        '--bypass-lock',
      ],
      // Sin la salida normal de Vite, pero con sus errores (p. ej. el puerto ocupado).
      { env: { MRLAB_API_TARGET: urlApi }, silencioso: true },
    );
    await esperarUrl(`http://127.0.0.1:${puertoDev}/api/health`, { proceso: dev, nombre: 'vite' });
    codigo = await playwright(`http://localhost:${puertoDev}`, []);
  }
  return codigo;
}

let salida = 1;
try {
  salida = (await principal()) ?? 1;
} catch (e) {
  console.error(`\n${e instanceof Error ? e.message : String(e)}`);
}
pararTodos();
console.log(
  salida === 0 ? '\n✔ Pruebas de navegador superadas.' : '\n✘ Fallaron las pruebas de navegador.',
);
process.exit(salida);
