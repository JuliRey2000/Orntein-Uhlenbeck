// Utilidades comunes de scripts/dev.mjs y scripts/e2e.mjs: arrancar la API y Vite como
// procesos hijos, esperar a que respondan y pararlos JUNTOS (también con Ctrl+C), en Linux,
// macOS y Windows. Solo usa módulos de Node: no necesita dependencias.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Carpeta frontend/ y raíz del repositorio. */
export const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RAIZ = path.resolve(FRONTEND, '..');
export const BACKEND = path.join(RAIZ, 'backend');

const ES_WINDOWS = process.platform === 'win32';

/** @type {Set<import('node:child_process').ChildProcess>} */
const hijos = new Set();

/**
 * Arranca un proceso hijo que muestra su salida con un prefijo. En Linux y macOS va en su
 * propio grupo de procesos para poder pararlo con todos sus descendientes (uvicorn
 * --reload crea un proceso de trabajo aparte).
 *
 * @param {string} nombre prefijo de la salida, p. ej. «api»
 * @param {string} orden ejecutable
 * @param {string[]} args argumentos
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv, silencioso?: boolean }} [opciones]
 */
export function arrancar(nombre, orden, args, opciones = {}) {
  const hijo = spawn(orden, args, {
    cwd: opciones.cwd ?? FRONTEND,
    env: { ...process.env, ...opciones.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !ES_WINDOWS,
    windowsHide: true,
  });
  hijos.add(hijo);
  const prefijo = `[${nombre}] `;
  /** @param {Buffer} trozo */
  const escribir = (trozo) => {
    if (opciones.silencioso) return;
    for (const linea of trozo.toString().split(/\r?\n/)) {
      if (linea.trim()) process.stdout.write(prefijo + linea + '\n');
    }
  };
  hijo.stdout?.on('data', escribir);
  hijo.stderr?.on('data', escribir);
  hijo.on('exit', () => hijos.delete(hijo));
  hijo.on('error', (e) => {
    console.error(`${prefijo}No se pudo arrancar «${orden}»: ${e.message}`);
  });
  return hijo;
}

/**
 * Para un proceso y sus descendientes.
 * @param {import('node:child_process').ChildProcess} hijo
 */
export function parar(hijo) {
  if (hijo.exitCode !== null || hijo.signalCode !== null || hijo.pid === undefined) return;
  try {
    if (ES_WINDOWS)
      spawnSync('taskkill', ['/pid', String(hijo.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-hijo.pid, 'SIGTERM');
  } catch {
    // Ya había terminado.
  }
}

/** Para todos los procesos arrancados con `arrancar`. */
export function pararTodos() {
  for (const hijo of hijos) parar(hijo);
}

/**
 * Espera a que una URL responda 200 (p. ej. /api/health) o a que el proceso termine.
 * @param {string} url
 * @param {{ segundos?: number, proceso?: import('node:child_process').ChildProcess, nombre?: string }} [o]
 */
export async function esperarUrl(url, o = {}) {
  const limite = Date.now() + (o.segundos ?? 90) * 1000;
  while (Date.now() < limite) {
    if (o.proceso && o.proceso.exitCode !== null) {
      throw new Error(`${o.nombre ?? 'El proceso'} terminó antes de responder en ${url}.`);
    }
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return;
    } catch {
      // Todavía no escucha.
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error(`Sin respuesta de ${url} tras ${o.segundos ?? 90} s.`);
}

/**
 * Para todos los hijos al salir, con Ctrl+C o si el proceso recibe SIGTERM.
 * @param {() => void} [alSalir] limpieza adicional (p. ej. borrar una carpeta temporal)
 */
export function pararAlSalir(alSalir) {
  let hecho = false;
  const limpiar = () => {
    if (hecho) return;
    hecho = true;
    pararTodos();
    alSalir?.();
  };
  process.on('exit', limpiar);
  for (const senal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) {
    process.on(senal, () => {
      limpiar();
      process.exit(130);
    });
  }
}

/**
 * Lee opciones «--nombre valor» y «--bandera» de la línea de órdenes.
 * @param {string[]} argv
 * @returns {{ opciones: Record<string, string | true>, resto: string[] }}
 */
export function leerOpciones(argv) {
  /** @type {Record<string, string | true>} */
  const opciones = {};
  /** @type {string[]} */
  const resto = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--') {
      resto.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith('--')) {
      const [clave, valorEnLinea] = a.slice(2).split('=', 2);
      const siguiente = argv[i + 1];
      if (valorEnLinea !== undefined) opciones[clave ?? ''] = valorEnLinea;
      else if (siguiente !== undefined && !siguiente.startsWith('--')) {
        opciones[clave ?? ''] = siguiente;
        i++;
      } else opciones[clave ?? ''] = true;
    } else resto.push(a);
  }
  return { opciones, resto };
}

/** Ruta del ejecutable de Python: --python, la variable PYTHON o «python». */
export function python(/** @type {Record<string, string | true>} */ opciones) {
  const elegido = opciones['python'];
  return typeof elegido === 'string' && elegido ? elegido : (process.env.PYTHON ?? 'python');
}

/** Script de un paquete de node_modules ejecutado con el mismo Node (sin npx ni shell). */
export function scriptDe(/** @type {string} */ relativo) {
  return path.join(FRONTEND, 'node_modules', relativo);
}
