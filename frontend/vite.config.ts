/// <reference types="vitest/config" />
// Configuración de Vite (desarrollo, compilación y vista previa) y de Vitest.
//
// El proxy reenvía /api (y /docs) a la API del laboratorio SIN cambiar la cabecera Host
// (changeOrigin: false): así la API ve la petición como de mismo origen
// (Origin = http://<Host>) y la acepta (decisiones F29 y F43). El destino se
// elige con MRLAB_API_TARGET (por defecto http://127.0.0.1:8000) y el puerto de
// Vite por línea de comandos: `npm run dev -- --port 5181`.
// Nada aquí depende de internet: no hay CDN ni fuentes externas.
import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

const apiTarget = process.env.MRLAB_API_TARGET ?? 'http://127.0.0.1:8000';

// /api y la documentación interactiva de la API (Swagger UI servido por el backend sin
// internet: /docs, /openapi.json y sus archivos en /static/swagger-ui; /redoc redirige).
const proxy: Record<string, ProxyOptions> = Object.fromEntries(
  ['/api', '/docs', '/redoc', '/openapi.json', '/static/swagger-ui'].map((ruta) => [
    ruta,
    { target: apiTarget, changeOrigin: false },
  ]),
);

/**
 * Content-Security-Policy de la aplicación compilada (decisión G104). nginx envía la misma en
 * «location /» (nginx/default.conf.template; una prueba del backend comprueba que coinciden)
 * y `vite preview` también, para que make e2e recorra el flujo completo con ella (también el
 * informe HTML abierto como blob:, que hereda esta política). No se aplica a `vite` en
 * desarrollo (la recarga en caliente usa scripts en línea y WebSocket).
 */
export const CSP_APLICACION = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy,
  },
  preview: {
    port: 4173,
    strictPort: true,
    proxy,
    headers: { 'Content-Security-Policy': CSP_APLICACION },
  },
  // Pre-empaqueta al arrancar las dependencias que solo se cargan bajo demanda (Plotly con
  // import dinámico, KaTeX desde las pestañas): si no, la primera vez que una pestaña las
  // usa, Vite las descubre y recarga la página (pruebas de navegador inestables).
  optimizeDeps: {
    include: ['plotly.js-dist-min', 'katex', 'openapi-fetch', 'zustand', 'zustand/react/shallow'],
  },
  build: {
    // plotly.js-dist-min ocupa ~4,7 MB y va en su propio fragmento (se carga al
    // dibujar el primer gráfico): el aviso de tamaño no aporta nada.
    chunkSizeWarningLimit: 5500,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
  },
});
