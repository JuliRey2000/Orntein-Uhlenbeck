// Genera (--write) o comprueba (--check) los tipos TypeScript de la API a partir
// del esquema OpenAPI versionado del backend (../backend/openapi.json, decisión F19).
//
//   npm run gen:types    → escribe src/api/schema.d.ts
//   npm run check:types  → falla si src/api/schema.d.ts no coincide con el esquema
//
// Las dos órdenes usan la misma función, así que el texto generado es idéntico.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import openapiTS, { astToString } from 'openapi-typescript';

const ESQUEMA = new URL('../../backend/openapi.json', import.meta.url);
const SALIDA = new URL('../src/api/schema.d.ts', import.meta.url);

const CABECERA = `/**
 * ARCHIVO GENERADO: no lo edites a mano.
 * Origen: backend/openapi.json (contrato de la API del laboratorio).
 * Regenerar: \`npm run gen:types\` · Comprobar: \`npm run check:types\`.
 */

`;

async function generar() {
  /** @type {import('openapi-typescript').OpenAPI3} */
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- JSON del esquema OpenAPI del backend
  const esquema = JSON.parse(await readFile(ESQUEMA, 'utf8'));
  // defaultNonNullable: false → un campo con valor por defecto que el esquema no marca como
  // obligatorio queda opcional: así un RunConfig mínimo ({pair}) es un cuerpo válido.
  const ast = await openapiTS(esquema, {
    alphabetize: false,
    defaultNonNullable: false,
    // Exporta cada esquema con su nombre (PairAnalysisOut, RunConfigIn…) además de components.
    rootTypes: true,
    rootTypesNoSchemaPrefix: true,
    rootTypesKeepCasing: true,
  });
  return CABECERA + astToString(ast);
}

const modo = process.argv[2];
if (modo !== '--write' && modo !== '--check') {
  console.error('Uso: node scripts/tipos-api.mjs --write | --check');
  process.exit(2);
}

const texto = await generar();
const ruta = fileURLToPath(SALIDA);

if (modo === '--write') {
  await writeFile(SALIDA, texto, 'utf8');
  console.warn(`Tipos de la API escritos en ${ruta}`);
} else {
  let actual;
  try {
    actual = await readFile(SALIDA, 'utf8');
  } catch {
    actual = '';
  }
  if (actual !== texto) {
    console.error(
      'src/api/schema.d.ts no coincide con ../backend/openapi.json. ' +
        'Ejecuta `npm run gen:types` y versiona el resultado.',
    );
    process.exit(1);
  }
  console.warn('src/api/schema.d.ts está al día con ../backend/openapi.json.');
}
