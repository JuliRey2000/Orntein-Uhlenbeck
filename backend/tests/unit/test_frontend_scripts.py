"""Scripts de Node que arrancan la API y Vite juntos (``make dev``, ``make e2e``).

Se ejecutan con el Node del equipo (si no hay Node, se omiten): son los que usa el alumno y
sus fallos dejaban la terminal colgada o con mensajes que no apuntaban a la causa (revisión
de operaciones de la fase 3).
"""

from __future__ import annotations

import http.server
import shutil
import subprocess
import threading
import time

import pytest

from mrlab.config import REPO_ROOT

SCRIPTS = REPO_ROOT / "frontend" / "scripts"
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(NODE is None, reason="Node no está instalado")


def _node(code: str, *, timeout: float = 30) -> subprocess.CompletedProcess[str]:
    """Ejecuta un módulo ES con acceso a ``procesos.mjs`` (como ``./procesos.mjs``)."""
    assert NODE is not None
    return subprocess.run(
        [NODE, "--input-type=module", "-e", code],
        cwd=SCRIPTS,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )


def test_esperar_url_notices_a_child_stopped_by_a_signal():
    """Un hijo parado con SIGTERM tiene exitCode null: antes se esperaban los 60 s enteros."""
    proc = _node(
        """
        import { arrancar, esperarUrl, parar } from './procesos.mjs';
        const hijo = arrancar('hijo', process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
        await new Promise((r) => setTimeout(r, 300));
        const fin = new Promise((r) => hijo.on('exit', r));
        parar(hijo);
        await fin;
        const t0 = Date.now();
        try {
          await esperarUrl('http://127.0.0.1:1/api/health', { proceso: hijo, nombre: 'Vite', segundos: 15 });
          console.log('RESPONDIO');
        } catch (e) {
          console.log(`${e.message} en ${Date.now() - t0} ms`);
        }
        """
    )
    assert proc.returncode == 0, proc.stderr
    assert "Vite terminó antes de responder" in proc.stdout
    ms = int(proc.stdout.rsplit(" en ", 1)[1].split()[0])
    assert ms < 3000


def test_silent_children_still_show_their_errors():
    """`silencioso` oculta la salida normal, no stderr (el motivo de que Vite no arranque)."""
    proc = _node(
        """
        import { arrancar } from './procesos.mjs';
        const hijo = arrancar('dev', process.execPath, [
          '-e', 'console.log("salida normal"); console.error("Error: Found another Vite dev process")',
        ], { silencioso: true });
        await new Promise((r) => hijo.on('exit', r));
        """
    )
    assert proc.returncode == 0, proc.stderr
    assert "[dev] Error: Found another Vite dev process" in proc.stdout
    assert "salida normal" not in proc.stdout


def test_e2e_bypasses_the_vite_lock_of_other_sessions():
    """Vite 8 no arranca un segundo `vite`/`vite preview` del proyecto sin --bypass-lock."""
    text = (SCRIPTS / "e2e.mjs").read_text(encoding="utf-8")
    assert text.count("'--bypass-lock'") == 2  # vista previa y desarrollo


class _SaludOk(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 (nombre de http.server)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"status": "ok"}')

    def log_message(self, *args):  # sin ruido en la salida de pytest
        pass


def test_make_dev_refuses_a_port_taken_by_another_api():
    """Con otra API en el puerto, make dev colgaba 60 s y acababa con un mensaje engañoso."""
    servidor = http.server.HTTPServer(("127.0.0.1", 0), _SaludOk)
    puerto = servidor.server_address[1]
    hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
    hilo.start()
    try:
        assert NODE is not None
        t0 = time.monotonic()
        proc = subprocess.run(
            [
                NODE,
                str(SCRIPTS / "dev.mjs"),
                "--python",
                "python-que-no-existe",
                "--port",
                str(puerto),
                "--web-port",
                "1",
            ],
            capture_output=True,
            text=True,
            timeout=40,
            check=False,
        )
        segundos = time.monotonic() - t0
    finally:
        servidor.shutdown()
        servidor.server_close()
    assert proc.returncode == 1
    assert f"Ya hay una API escuchando en http://127.0.0.1:{puerto}" in proc.stderr
    assert segundos < 10
