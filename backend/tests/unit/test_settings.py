"""Settings: validación en español, carpetas derivadas de MRLAB_DATA_DIR y nivel de registro."""

from __future__ import annotations

import logging
from pathlib import Path

import pytest

from mrlab.config import Settings, configure_logging, get_settings
from mrlab.domain.errors import ConfigError


@pytest.mark.parametrize(
    ("var", "value"),
    [
        ("MRLAB_JOB_WORKERS", "0"),
        ("MRLAB_JOB_WORKERS", "-3"),
        ("MRLAB_MAX_UPLOAD_MB", "-5"),
        ("MRLAB_LOG_LEVEL", "ruidoso"),
    ],
)
def test_invalid_values_name_the_variable_in_spanish(monkeypatch, var, value) -> None:
    """Regresión: MRLAB_JOB_WORKERS=0 impedía arrancar con «max_workers must be greater than 0»
    y MRLAB_MAX_UPLOAD_MB negativo hacía que todo CSV respondiera 413."""
    monkeypatch.setenv(var, value)
    with pytest.raises(ConfigError) as err:
        get_settings()
    assert err.value.code == "CONFIGURACION_INVALIDA"
    assert var in err.value.message and ".env" in err.value.message
    assert "greater" not in err.value.message


def test_data_dir_moves_every_data_folder(monkeypatch, tmp_path) -> None:
    """Regresión: MRLAB_DATA_DIR no movía la caché, los estudios ni las subidas."""
    monkeypatch.setenv("MRLAB_DATA_DIR", str(tmp_path / "otros"))
    monkeypatch.delenv("MRLAB_CACHE_DIR", raising=False)
    monkeypatch.setenv("MRLAB_STUDIES_DIR", str(tmp_path / "estudios"))
    settings = Settings(_env_file=None)  # sin el .env del alumno
    assert settings.cache_dir == tmp_path / "otros" / "cache"
    assert settings.uploads_dir == tmp_path / "otros" / "uploads"
    assert settings.studies_dir == tmp_path / "estudios"  # explícita: se respeta


def test_explicit_folders_are_kept() -> None:
    settings = Settings(_env_file=None, data_dir=Path("/x"), cache_dir=Path("/c"))
    assert settings.cache_dir == Path("/c") and settings.uploads_dir == Path("/x/uploads")


def test_log_level_is_applied(monkeypatch) -> None:
    """Regresión: MRLAB_LOG_LEVEL no tenía efecto (ningún código lo leía)."""
    monkeypatch.setenv("MRLAB_LOG_LEVEL", "debug")
    assert Settings(_env_file=None).log_level == "DEBUG"
    logger = logging.getLogger("mrlab")
    previous = logger.level
    try:
        configure_logging("DEBUG")
        assert logging.getLogger("mrlab.api").getEffectiveLevel() == logging.DEBUG
    finally:
        logger.setLevel(previous)
