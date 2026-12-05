// Pruebas de navegador (Playwright) contra un servidor YA arrancado: este archivo no
// arranca servidores para que cada agente use sus propios puertos.
//
//   E2E_BASE_URL=http://localhost:5181 npx playwright test
//   E2E_BASE_URL=http://localhost:5181 npx playwright test src/tabs/Backtest
//
// Variables: E2E_BASE_URL (por defecto http://localhost:5173), E2E_SALIDA (carpeta de
// resultados; por defecto test-results) y E2E_CAPTURAS (si se define, las pruebas
// guardan ahí sus capturas).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['e2e/**/*.e2e.ts', 'src/tabs/**/*.e2e.ts'],
  outputDir: process.env.E2E_SALIDA ?? 'test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    locale: 'es-ES',
    timezoneId: 'UTC',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
      },
    },
  ],
});
