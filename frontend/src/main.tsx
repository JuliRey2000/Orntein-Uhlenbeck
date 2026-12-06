import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './index.css';
import { App } from './App';
import { LimiteError } from './components/LimiteError';
import { labStore } from './store';

// Herramientas para desarrollar y probar pestañas (window.__lab). Solo en `npm run dev`:
// el bloque desaparece del paquete de producción.
if (import.meta.env.DEV) {
  void import('./dev/herramientas').then((m) => m.instalarHerramientas());
}

const raiz = document.getElementById('root');
if (!raiz) throw new Error('No se encontró el elemento #root en index.html.');

// Cada pestaña, la cabecera y el panel lateral tienen su propio límite de errores; este es
// el último recurso (G102, G110). «Volver a intentarlo» vacía antes el estado del
// laboratorio: volver a dibujar lo mismo volvería a fallar.
createRoot(raiz).render(
  <StrictMode>
    <LimiteError
      ambito="raiz"
      nombre="el laboratorio"
      alReintentar={() => labStore.getState().reiniciar()}
    >
      <App />
    </LimiteError>
  </StrictMode>,
);
