"""Copia en el paquete los archivos de Swagger UI que sirve ``/docs`` (sin CDN, sin internet).

``/docs`` debe funcionar sin conexión (criterio de la fase 3), así que los archivos de
``swagger-ui-dist`` se versionan dentro del paquete, en
``backend/src/mrlab/api/static/swagger-ui/``. Este script los obtiene de forma reproducible:

- versión FIJA (``VERSION``) del paquete npm ``swagger-ui-dist``;
- comprueba el SHA-256 del archivo .tgz publicado y el de cada archivo copiado;
- copia solo lo necesario: el bundle de JavaScript, la hoja de estilos, el icono y las licencias
  (Apache-2.0 de Swagger UI y las de las librerías incluidas en el bundle).

Uso (desde la raíz del repositorio):

    python backend/scripts/vendor_swagger_ui.py                # descarga del registro npm y copia
    python backend/scripts/vendor_swagger_ui.py --tarball swagger-ui-dist-5.35.1.tgz
    python backend/scripts/vendor_swagger_ui.py --check        # sin red: verifica lo copiado

Para cambiar de versión: actualiza ``VERSION``, ``TARBALL_SHA256`` y ``FILES`` (los SHA-256 que
imprime ``--print-hashes`` tras revisar el contenido del paquete nuevo), ejecuta el script y
actualiza ``SWAGGER_UI_VERSION`` en ``mrlab/api/docs_ui.py`` (una prueba comprueba que coinciden).
No necesita el paquete ``mrlab`` instalado.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import sys
import tarfile
import urllib.request
from pathlib import Path

VERSION = "5.35.1"
TARBALL_URL = f"https://registry.npmjs.org/swagger-ui-dist/-/swagger-ui-dist-{VERSION}.tgz"
#: SHA-256 del .tgz publicado en el registro npm para ``VERSION``.
TARBALL_SHA256 = "d0aefadc276b19faff1e58bc1777e03667f7cb82fc89b273d209c0287865f415"
#: Archivos que se copian (nombre dentro de ``package/`` → SHA-256 esperado).
FILES = {
    "swagger-ui-bundle.js": "d0e0bee93732408c91fbad05cb0c2812e9ad37e94d12799c5503a9fe7afa2b82",
    "swagger-ui.css": "5ed08757e53da3e026d6cbecc61fe5d43585c9560b302d534ad56692519a273d",
    "favicon-32x32.png": "3ed612f41e050ca5e7000cad6f1cbe7e7da39f65fca99c02e99e6591056e5837",
    "LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    "NOTICE": "0d20d1adef18aee3f40dd258172155521ce702ac445cb5f7b7d60ed32dad2fb2",
    "swagger-ui-bundle.js.LICENSE.txt": (
        "37eb6e7e59aed57b2c1acf076574b818ea07b74265717e0bd67b59e0baf9abbb"
    ),
}
DEST = Path(__file__).resolve().parents[1] / "src" / "mrlab" / "api" / "static" / "swagger-ui"
#: Tamaño máximo aceptado del .tgz (el de 5.35.1 ocupa unos 3,4 MB).
MAX_TARBALL_BYTES = 32 * 1024 * 1024


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _download(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "mrlab-vendor-swagger-ui"})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read(MAX_TARBALL_BYTES + 1)
    if len(data) > MAX_TARBALL_BYTES:
        raise SystemExit(f"El archivo descargado supera {MAX_TARBALL_BYTES} bytes.")
    return data


def extract(tarball: bytes) -> dict[str, bytes]:
    """Contenido verificado de ``FILES`` dentro del .tgz (también verifica el .tgz)."""
    digest = sha256(tarball)
    if digest != TARBALL_SHA256:
        raise SystemExit(
            f"SHA-256 del paquete inesperado: {digest} (se esperaba {TARBALL_SHA256}). "
            "No se copia nada."
        )
    found: dict[str, bytes] = {}
    with tarfile.open(fileobj=io.BytesIO(tarball), mode="r:gz") as archive:
        for member in archive.getmembers():
            name = member.name.removeprefix("package/")
            if name not in FILES or not member.isfile():
                continue
            handle = archive.extractfile(member)
            if handle is None:
                continue
            content = handle.read()
            if sha256(content) != FILES[name]:
                raise SystemExit(f"SHA-256 inesperado para {name}. No se copia nada.")
            found[name] = content
    missing = sorted(set(FILES) - set(found))
    if missing:
        raise SystemExit(f"Faltan en el paquete: {', '.join(missing)}. No se copia nada.")
    return found


def check(dest: Path) -> list[str]:
    """Problemas de la copia actual (lista vacía si está completa y sin cambios)."""
    problems = []
    for name, expected in FILES.items():
        path = dest / name
        if not path.is_file():
            problems.append(f"falta {name}")
        elif sha256(path.read_bytes()) != expected:
            problems.append(f"{name} no coincide con swagger-ui-dist {VERSION}")
    extra = sorted(p.name for p in dest.iterdir() if p.name not in FILES) if dest.is_dir() else []
    problems += [f"archivo no esperado: {name}" for name in extra]
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=(
            f"Copia los archivos de swagger-ui-dist {VERSION} (verificados con SHA-256) que "
            "sirve /docs sin internet."
        )
    )
    parser.add_argument(
        "--tarball",
        type=Path,
        help="usa este swagger-ui-dist-<versión>.tgz local en lugar de descargarlo",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="no descarga ni escribe: comprueba la copia actual (código 1 si no coincide)",
    )
    parser.add_argument(
        "--print-hashes",
        action="store_true",
        help="muestra los SHA-256 del paquete y de sus archivos (para cambiar de versión)",
    )
    parser.add_argument(
        "--dest", type=Path, default=DEST, help=f"carpeta de destino (por defecto {DEST})"
    )
    args = parser.parse_args(argv)
    dest: Path = args.dest

    if args.check:
        problems = check(dest)
        if problems:
            print(
                f"{dest} no coincide con swagger-ui-dist {VERSION}: {'; '.join(problems)}. "
                "Vuelve a copiarlo con `python backend/scripts/vendor_swagger_ui.py`.",
                file=sys.stderr,
            )
            return 1
        print(f"{dest} coincide con swagger-ui-dist {VERSION}.")
        return 0

    tarball = args.tarball.read_bytes() if args.tarball else _download(TARBALL_URL)
    if args.print_hashes:
        print(f"paquete {sha256(tarball)}")
        with tarfile.open(fileobj=io.BytesIO(tarball), mode="r:gz") as archive:
            for member in archive.getmembers():
                handle = archive.extractfile(member) if member.isfile() else None
                if handle is not None:
                    print(f"{member.name.removeprefix('package/')} {sha256(handle.read())}")
        return 0

    files = extract(tarball)
    dest.mkdir(parents=True, exist_ok=True)
    for old in dest.iterdir():
        if old.is_file() and old.name not in FILES:
            old.unlink()
    for name in sorted(files):
        (dest / name).write_bytes(files[name])
    print(f"swagger-ui-dist {VERSION} copiado en {dest} ({len(files)} archivos verificados).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
