// Preparación común de las pruebas de Vitest (entorno jsdom).
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom no implementa estas API del navegador. Los componentes ya se protegen (comprueban
// que existan), pero con estos sustitutos mínimos las pruebas recorren el mismo camino que
// el navegador: el diálogo modal se abre con showModal y el índice desplaza la página.
if (typeof HTMLDialogElement !== 'undefined') {
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (typeof proto.close !== 'function') {
    proto.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}
// Sin el paquete «canvas», jsdom avisa por consola al pedir un contexto 2D: se devuelve null
// sin aviso, como un navegador sin canvas (las etiquetas de los gráficos se estiman; G122).
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as typeof HTMLCanvasElement.prototype.getContext;
}
if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoView() {};
}

afterEach(() => {
  cleanup();
});
