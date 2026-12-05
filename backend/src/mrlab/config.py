"""Configuración leída del entorno (.env). Nada de esto llega al navegador.

- Las carpetas de la caché, los estudios y las subidas se derivan de ``MRLAB_DATA_DIR`` salvo
  que se indiquen por separado (decisión F37): cambiar solo ``MRLAB_DATA_DIR`` mueve las tres.
- ``get_settings()`` valida los valores y, si alguno no es válido, lanza ``ConfigError`` en
  español con el nombre de la variable ``MRLAB_…`` y el rango admitido.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Literal

from pydantic import Field, ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from mrlab.domain.errors import ConfigError

BACKEND_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_ROOT.parent

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]

#: Subcarpetas de ``data_dir`` cuando no se indican por separado.
_DATA_SUBDIRS = {"cache_dir": "cache", "studies_dir": "studies", "uploads_dir": "uploads"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", ".env"), env_prefix="MRLAB_", extra="ignore"
    )

    data_dir: Path = REPO_ROOT / "data"
    cache_dir: Path = REPO_ROOT / "data" / "cache"
    studies_dir: Path = REPO_ROOT / "data" / "studies"
    uploads_dir: Path = REPO_ROOT / "data" / "uploads"
    providers_file: Path = BACKEND_ROOT / "providers.toml"
    yahoo_max_retries: int = 4
    yahoo_backoff_base_seconds: float = 1.0
    cors_origins: str = "http://localhost:5173,http://localhost:8080"
    #: Nombres con los que se puede llegar a la API (cabecera Host; «*» = cualquiera). Protege
    #: de DNS rebinding: una página ajena cuyo dominio resuelve a 127.0.0.1 (decisión F43).
    allowed_hosts: str = "localhost,127.0.0.1,::1"
    log_level: LogLevel = "INFO"
    job_workers: int = Field(2, ge=1, le=32)
    max_upload_mb: float = Field(10.0, gt=0, le=1024)

    @field_validator("log_level", mode="before")
    @classmethod
    def _upper(cls, value: object) -> object:
        return value.strip().upper() if isinstance(value, str) else value

    @model_validator(mode="after")
    def _derive_data_folders(self) -> Settings:
        for field, sub in _DATA_SUBDIRS.items():
            if field not in self.model_fields_set:
                setattr(self, field, self.data_dir / sub)
        return self


_RANGES = {
    "job_workers": "un entero entre 1 y 32",
    "max_upload_mb": "un número mayor que 0 y como máximo 1.024",
    "log_level": "DEBUG, INFO, WARNING, ERROR o CRITICAL",
}


def get_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as exc:
        problems = []
        for err in exc.errors():
            field = str(err["loc"][0]) if err.get("loc") else ""
            expected = _RANGES.get(field, "un valor válido")
            received = err.get("input")
            shown = f" (se recibió «{received}»)" if isinstance(received, str | int | float) else ""
            problems.append(f"MRLAB_{field.upper()} debe ser {expected}{shown}")
        raise ConfigError(
            "Configuración no válida del laboratorio: "
            + "; ".join(problems)
            + ". Corrige el archivo .env o las variables de entorno y vuelve a arrancar.",
            code="CONFIGURACION_INVALIDA",
            details={"variables": [p.split(" ")[0] for p in problems]},
        ) from None


def configure_logging(level: str) -> None:
    """Nivel de los registros ``mrlab.*`` (MRLAB_LOG_LEVEL). Si nadie configuró el logging,
    añade un manejador a la consola para que los avisos y DEBUG se vean junto a uvicorn."""
    logger = logging.getLogger("mrlab")
    logger.setLevel(level)
    if not logger.handlers and not logging.getLogger().handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s:     %(name)s - %(message)s"))
        logger.addHandler(handler)
