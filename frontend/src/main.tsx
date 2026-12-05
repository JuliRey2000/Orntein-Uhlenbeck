import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './index.css';
import { App } from './App';
import { LimiteError } from './components/LimiteError';

// Herramientas para desarrollar y probar pestañas (window.__lab). Solo en `npm run dev`:
// el bloque desaparece del paquete de producción.
if (import.meta.env.DEV) {
  void import('./dev/herramientas').then((m) => m.instalarHerramientas());
}

const raiz = document.getElementById('root');
if (!raiz) throw new Error('No se encontró el elemento #root en index.html.');

// Cada pestaña tiene su propio límite de errores; este es el último recurso (G102).
createRoot(raiz).render(
  <StrictMode>
    <LimiteError nombre="el laboratorio" aviso>
      <App />
    </LimiteError>
  </StrictMode>,
);
