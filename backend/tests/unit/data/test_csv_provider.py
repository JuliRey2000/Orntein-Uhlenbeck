"""Proveedor CSV: formatos tolerantes, errores claros y registro con metadatos."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime

import numpy as np
import pandas as pd
import pytest
from pydantic import ValidationError

from mrlab.config import BACKEND_ROOT
from mrlab.data.providers.csv_provider import (
    CSVMetadata,
    CSVProvider,
    build_metadata,
    origin_from_filename,
    parse_csv,
    parse_metadata,
)
from mrlab.domain.errors import DataError, ProviderError
from mrlab.domain.models import AssetClass, DataOrigin, PriceType

META = CSVMetadata(symbol="KO", name="Coca-Cola", currency="USD", asset_class=AssetClass.EQUITY)


def dates_of(series) -> list[date]:
    return [ts.date() for ts in series.data.index]


def test_comma_separated():
    s = parse_csv("date,close,open\n2020-01-02,10.5,10\n2020-01-03,11.25,10.6\n", META)
    assert dates_of(s) == [date(2020, 1, 2), date(2020, 1, 3)]
    assert s.close.tolist() == [10.5, 11.25]
    assert list(s.data.columns) == ["close", "open"]
    assert (s.data.dtypes == "float64").all()
    assert s.data.index.name == "date" and s.data.index.tz is None
    assert s.meta.asset.symbol == "KO" and s.meta.asset.currency == "USD"
    assert s.meta.price_type == PriceType.CLOSE and s.meta.n_obs == 2
    assert s.meta.asset.provider == "csv"


def test_semicolon_with_decimal_comma_and_thousands():
    text = "fecha;cierre;volumen\n2020-01-02;1.234,56;1000\n2020-01-03;10,5;\n2020-01-06;12.75;3\n"
    s = parse_csv(text, META)
    assert s.close.tolist() == [1234.56, 10.5, 12.75]
    assert s.data["volume"].iloc[0] == 1000.0 and np.isnan(s.data["volume"].iloc[1])


def test_tab_separated():
    s = parse_csv("date\tclose\n2020-01-02\t3,5\n", META)
    assert s.close.tolist() == [3.5]


def test_spanish_aliases_case_accents_and_spaces():
    text = " Fecha ; Cierre ; Máximo ; MINIMO ; Apertura ; Volumen ; Notas\n2020-01-02;10;11;9;9,5;100;x\n"
    s = parse_csv(text, META)
    assert list(s.data.columns) == ["close", "open", "high", "low", "volume"]
    assert s.data.iloc[0].tolist() == [10.0, 9.5, 11.0, 9.0, 100.0]


def test_utf8_bom_bytes():
    content = "﻿date,close\n2020-01-02,1.5\n".encode()
    assert content.startswith(b"\xef\xbb\xbf")
    s = parse_csv(content, META)
    assert s.close.tolist() == [1.5]


def test_excel_windows_1252_bytes():
    content = "fecha;cierre;máximo\n2020-01-02;1,5;2\n".encode("cp1252")
    s = parse_csv(content, META)
    assert s.data["high"].tolist() == [2.0]


def test_datetime_values_drop_the_time():
    text = "date,close\n2020-01-02 16:00:00,1\n2020-01-03T00:00:00Z,2\n"
    s = parse_csv(text, META)
    assert dates_of(s) == [date(2020, 1, 2), date(2020, 1, 3)]


def test_raw_rows_are_not_sorted_deduplicated_or_filled():
    text = "date,close\n2020-01-03,2\n2020-01-02,1\n2020-01-03,2.5\n2020-01-06,\n2020-01-07,#N/D\n"
    s = parse_csv(text, META)
    assert dates_of(s) == [
        date(2020, 1, 3),
        date(2020, 1, 2),
        date(2020, 1, 3),
        date(2020, 1, 6),
        date(2020, 1, 7),
    ]
    assert s.close.iloc[:3].tolist() == [2.0, 1.0, 2.5]
    assert s.close.iloc[3:].isna().all()


def test_blank_lines_are_ignored():
    s = parse_csv("date;close\n\n2020-01-02;1\n;\n", META)
    assert len(s.data) == 1


@pytest.mark.parametrize("content", [b"", "", "   \n\n", "date,close\n", "date,close\n,\n"])
def test_empty_file(content):
    with pytest.raises(DataError) as exc_info:
        parse_csv(content, META)
    assert exc_info.value.code == "CSV_VACIO"
    assert "encabezado" in exc_info.value.message


def test_missing_required_column_lists_found_columns():
    with pytest.raises(DataError) as exc_info:
        parse_csv("fecha,precio\n2020-01-02,1\n", META)
    err = exc_info.value
    assert err.code == "CSV_FALTA_COLUMNA"
    assert "«close»" in err.message and "«fecha»" in err.message and "«precio»" in err.message
    assert err.details["faltan"] == ["close"]


def test_wrong_separator_hint_when_columns_merge():
    with pytest.raises(DataError) as exc_info:
        parse_csv("date|close\n2020-01-02|1\n", META)
    assert exc_info.value.code == "CSV_FALTA_COLUMNA"
    assert "separador" in exc_info.value.message


@pytest.mark.parametrize("bad", ["02/01/2020", "2020-02-30", "ayer", ""])
def test_invalid_dates_show_examples(bad):
    with pytest.raises(DataError) as exc_info:
        parse_csv(f"date,close\n2020-01-02,1\n{bad},2\n", META)
    err = exc_info.value
    assert err.code == "CSV_FECHA_INVALIDA"
    assert "línea 3" in err.message and f"«{bad}»" in err.message
    assert "AAAA-MM-DD" in err.message
    assert err.details["ejemplos"] == [{"linea": 3, "valor": bad}]


def test_non_numeric_close_shows_examples():
    with pytest.raises(DataError) as exc_info:
        parse_csv("date,close\n2020-01-02,abc\n2020-01-03,1\n2020-01-06,1O\n", META)
    err = exc_info.value
    assert err.code == "CSV_VALOR_NO_NUMERICO"
    assert "«close»" in err.message and "«abc»" in err.message and "«1O»" in err.message
    assert "2 valor" in err.message


def test_decimal_comma_in_comma_file_is_malformed():
    with pytest.raises(DataError) as exc_info:
        parse_csv("date,close\n2020-01-02,1,5\n", META)
    assert exc_info.value.code == "CSV_MAL_FORMADO"
    assert "línea 2" in exc_info.value.message


def test_duplicate_column_alias():
    with pytest.raises(DataError) as exc_info:
        parse_csv("fecha,date,close\n2020-01-02,2020-01-02,1\n", META)
    assert exc_info.value.code == "CSV_COLUMNA_DUPLICADA"


def test_metadata_normalization_and_validation():
    meta = CSVMetadata(symbol=" ko ", name="", currency="usd", asset_class=AssetClass.EQUITY)
    assert meta.symbol == "ko" and meta.name == "ko" and meta.currency == "USD"
    with pytest.raises(ValidationError, match="3 letras"):
        CSVMetadata(symbol="KO", name="KO", currency="dólares", asset_class=AssetClass.EQUITY)
    with pytest.raises(ValidationError, match="símbolo"):
        CSVMetadata(symbol="  ", name="KO", currency="USD", asset_class=AssetClass.EQUITY)


def test_synthetic_metadata_is_always_labelled():
    meta = CSVMetadata(
        symbol="SINT-X",
        name="Mi par",
        currency="USD",
        asset_class=AssetClass.EQUITY,
        origin=DataOrigin.SYNTHETIC,
    )
    assert meta.price_type == PriceType.SYNTHETIC
    assert meta.name == "SINTÉTICO — Mi par"
    by_price_type = CSVMetadata(
        symbol="SINT-Y",
        name="SINTÉTICO — Y",
        currency="USD",
        asset_class=AssetClass.EQUITY,
        price_type=PriceType.SYNTHETIC,
    )
    assert by_price_type.origin == DataOrigin.SYNTHETIC and by_price_type.name == "SINTÉTICO — Y"


# --------------------------------------------------------------------------- proveedor

CONTENT = "date,close\n2020-01-02,1\n2020-01-03,2\n2020-01-06,3\n2020-01-07,4\n"


def test_register_get_history_and_sidecar(tmp_path):
    provider = CSVProvider(tmp_path / "uploads")
    registered = provider.register(CONTENT, META)

    csv_file = tmp_path / "uploads" / "KO.csv"
    sidecar = tmp_path / "uploads" / "KO.meta.json"
    assert csv_file.read_text() == CONTENT
    assert CSVMetadata.model_validate(json.loads(sidecar.read_text(encoding="utf-8"))) == META
    assert registered.meta.n_obs == 4

    s = provider.get_history("ko", date(2020, 1, 3), date(2020, 1, 6))
    assert dates_of(s) == [date(2020, 1, 3), date(2020, 1, 6)]
    assert s.meta.requested_start == date(2020, 1, 3) and s.meta.requested_end == date(2020, 1, 6)
    assert s.meta.coverage_start == date(2020, 1, 3) and s.meta.n_obs == 2
    mtime = datetime.fromtimestamp(csv_file.stat().st_mtime, tz=UTC)
    assert s.meta.retrieved_at == mtime

    assert provider.list_symbols() == ["KO"]
    assert provider.get_metadata("KO").name == "Coca-Cola"
    assert [a.symbol for a in provider.search("coca")] == ["KO"]
    assert [a.symbol for a in provider.search("")] == ["KO"]
    assert provider.search("pepsi") == []


def test_unknown_symbol_and_empty_range(tmp_path):
    provider = CSVProvider(tmp_path)
    assert provider.list_symbols() == []
    provider.register(CONTENT, META)
    with pytest.raises(ProviderError) as exc_info:
        provider.get_history("PEP", date(2020, 1, 1), date(2020, 12, 31))
    assert exc_info.value.code == "SIMBOLO_SIN_DATOS" and "KO" in exc_info.value.message
    with pytest.raises(ProviderError) as exc_info:
        provider.get_history("KO", date(2021, 1, 1), date(2021, 12, 31))
    assert exc_info.value.code == "SIMBOLO_SIN_DATOS"


def test_synthetic_origin_uses_prefixed_file_and_labels(tmp_path):
    provider = CSVProvider(tmp_path)
    meta = CSVMetadata(
        symbol="SINT-COI-A",
        name="Par",
        currency="USD",
        asset_class=AssetClass.EQUITY,
        origin=DataOrigin.SYNTHETIC,
    )
    s = provider.register(CONTENT, meta)
    assert (tmp_path / "SINTETICO_SINT-COI-A.csv").exists()
    assert (tmp_path / "SINTETICO_SINT-COI-A.meta.json").exists()
    assert s.is_synthetic and s.meta.retrieved_at is None
    assert s.meta.price_type == PriceType.SYNTHETIC
    assert s.meta.asset.name.startswith("SINTÉTICO — ")
    assert "SINTÉTICOS" in s.meta.source_note
    assert provider.get_history("SINT-COI-A", date(2020, 1, 1), date(2020, 12, 31)).is_synthetic


def test_invalid_content_is_not_saved(tmp_path):
    provider = CSVProvider(tmp_path)
    with pytest.raises(DataError):
        provider.register("date,close\n2020-01-02,abc\n", META)
    assert list(tmp_path.iterdir()) == []


def test_re_registering_a_symbol_replaces_previous_files(tmp_path):
    provider = CSVProvider(tmp_path)
    provider.register(
        CONTENT, CSVMetadata.model_validate({**META.model_dump(), "origin": DataOrigin.SYNTHETIC})
    )
    provider.register("date,close\n2020-01-02,9\n", META)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["KO.csv", "KO.meta.json"]
    assert provider.get_history("KO", date(2020, 1, 1), date(2020, 1, 31)).close.tolist() == [9.0]


def test_index_symbol_gets_safe_file_name_and_proxy_suggestion(tmp_path):
    provider = CSVProvider(tmp_path)
    meta = CSVMetadata(symbol="^GSPC", name="S&P 500", currency="USD", asset_class=AssetClass.INDEX)
    provider.register(CONTENT, meta)
    assert (tmp_path / "_GSPC.csv").exists()
    asset = provider.get_metadata("^gspc")
    assert not asset.executable and asset.suggested_proxy == "SPY"


def test_symbols_with_same_safe_name_do_not_overwrite_each_other(tmp_path):
    provider = CSVProvider(tmp_path)
    provider.register(
        CONTENT, META.model_copy(update={"symbol": "GC=F", "asset_class": AssetClass.FUTURE})
    )
    provider.register("date,close\n2020-01-02,7\n", META.model_copy(update={"symbol": "GC_F"}))
    assert provider.list_symbols() == ["GC=F", "GC_F"]
    assert provider.get_history("GC=F", date(2020, 1, 1), date(2020, 1, 31)).meta.n_obs == 4
    assert provider.get_history("GC_F", date(2020, 1, 1), date(2020, 1, 31)).close.tolist() == [7.0]


def test_default_directory_comes_from_settings(monkeypatch, tmp_path):
    monkeypatch.setenv("MRLAB_UPLOADS_DIR", str(tmp_path / "subidas"))
    assert CSVProvider().directory == tmp_path / "subidas"


def test_index_dtype_matches_other_providers():
    s = parse_csv(CONTENT, META)
    assert (
        s.data.index.dtype
        == pd.DatetimeIndex(pd.bdate_range("2020-01-01", periods=1)).as_unit("us").dtype
    )


# --------------------------------------------------------------------------- origen SINTÉTICO
# Hallazgo de la revisión: un CSV sintético sin su sidecar se exportaba como HISTÓRICO.

EXAMPLES_DATA = BACKEND_ROOT.parent / "examples" / "data"


@pytest.mark.parametrize("value", ["SINTETICO", "sintético", " Sintetico ", "SINTÉTICO"])
def test_data_type_column_synthetic_forces_synthetic_origin(value):
    text = f"tipo_datos,date,close\n{value},2020-01-02,1\n{value},2020-01-03,2\n"
    declared = META.model_copy(update={"price_type": PriceType.ADJUSTED_CLOSE})
    s = parse_csv(text, declared)
    assert s.is_synthetic and s.meta.asset.origin == DataOrigin.SYNTHETIC
    assert s.meta.price_type == PriceType.SYNTHETIC
    assert s.meta.asset.name.startswith("SINTÉTICO — ")
    assert "SINTÉTICOS" in s.meta.source_note
    assert any("tipo_datos" in note for note in s.meta.asset.notes)
    assert list(s.data.columns) == ["close"]  # la columna no es un precio


def test_data_type_column_historical_or_blank_keeps_declared_metadata():
    s = parse_csv("date,close,Tipo de datos\n2020-01-02,1,HISTÓRICO\n2020-01-03,2,\n", META)
    assert not s.is_synthetic and s.meta.price_type == PriceType.CLOSE
    assert s.meta.asset.notes == ()


def test_data_type_column_with_one_synthetic_row_and_blanks_is_synthetic():
    s = parse_csv("date,close,tipo_datos\n2020-01-02,1,\n2020-01-03,2,SINTETICO\n", META)
    assert s.is_synthetic


def test_historical_column_never_downgrades_declared_synthetic_data():
    meta = META.model_copy(update={"origin": DataOrigin.SYNTHETIC})
    meta = CSVMetadata.model_validate(meta.model_dump())
    s = parse_csv("date,close,tipo_datos\n2020-01-02,1,HISTORICO\n", meta)
    assert s.is_synthetic and s.meta.price_type == PriceType.SYNTHETIC
    assert any("HISTORICO" in note for note in s.meta.asset.notes)


@pytest.mark.parametrize(
    "rows, code, words",
    [
        ("2020-01-02,1,HISTORICO\n2020-01-03,2,SINTETICO\n", "CSV_TIPO_DATOS_MEZCLADO", "mezcla"),
        ("2020-01-02,1,REAL\n2020-01-03,2,HISTORICO\n", "CSV_TIPO_DATOS_DESCONOCIDO", "REAL"),
    ],
)
def test_data_type_column_mixed_or_unknown_values_are_errors(rows, code, words):
    with pytest.raises(DataError) as exc_info:
        parse_csv("date,close,tipo_datos\n" + rows, META)
    assert exc_info.value.code == code
    assert words in exc_info.value.message
    assert "línea" in exc_info.value.message


@pytest.mark.parametrize(
    "name, expected",
    [
        ("SINTETICO_SINT-COI-A.csv", DataOrigin.SYNTHETIC),
        ("sintético_ko.csv", DataOrigin.SYNTHETIC),
        ("/tmp/x/SINTETICO_KO.csv", DataOrigin.SYNTHETIC),
        ("C:\\Users\\ana\\SINTETICO_KO.csv", DataOrigin.SYNTHETIC),
        ("KO.csv", None),
        ("datos/SINTETICO_/KO.csv", None),  # solo cuenta el nombre, no la carpeta
        ("SINTETICOS.csv", None),
        ("", None),
        (None, None),
    ],
)
def test_origin_from_filename(name, expected):
    assert origin_from_filename(name) == expected


def test_example_synthetic_csv_without_sidecar_is_never_historical(tmp_path):
    """Reproduce el hallazgo: copiar solo el CSV sintético y declararlo como histórico."""
    source = EXAMPLES_DATA / "SINTETICO_SINT-COI-A.csv"
    declared = build_metadata(
        symbol="SINT-COI-A",
        name="SINT-COI-A",
        currency="USD",
        asset_class="accion",
        price_type="cierre_ajustado",
    )
    assert declared.origin == DataOrigin.HISTORICAL
    provider = CSVProvider(tmp_path)
    s = provider.register(source.read_bytes(), declared, filename=source.name)

    assert s.is_synthetic and s.meta.price_type == PriceType.SYNTHETIC
    assert any("SINTETICO_SINT-COI-A.csv" in note for note in s.meta.asset.notes)
    assert (tmp_path / "SINTETICO_SINT-COI-A.csv").exists()
    stored = parse_metadata((tmp_path / "SINTETICO_SINT-COI-A.meta.json").read_bytes())
    assert stored.origin == DataOrigin.SYNTHETIC  # el sidecar guarda los metadatos efectivos
    again = provider.get_history("SINT-COI-A", date(1900, 1, 1), date(2100, 12, 31))
    assert again.is_synthetic and again.meta.retrieved_at is None
    assert provider.get_metadata("SINT-COI-A").is_synthetic


def test_register_with_data_type_column_saves_effective_metadata(tmp_path):
    provider = CSVProvider(tmp_path)
    s = provider.register(
        "tipo_datos,date,close\nSINTETICO,2020-01-02,1\n", META, filename="ko.csv"
    )
    assert s.is_synthetic
    assert sorted(p.name for p in tmp_path.iterdir()) == [
        "SINTETICO_KO.csv",
        "SINTETICO_KO.meta.json",
    ]


def test_file_stored_with_synthetic_prefix_is_never_historical(tmp_path):
    # Archivos colocados a mano: nombre SINTETICO_ con un sidecar que dice HISTORICO.
    (tmp_path / "SINTETICO_KO.csv").write_text(CONTENT, encoding="utf-8")
    (tmp_path / "SINTETICO_KO.meta.json").write_text(META.model_dump_json(), encoding="utf-8")
    provider = CSVProvider(tmp_path)
    assert provider.get_history("KO", date(2020, 1, 1), date(2020, 12, 31)).is_synthetic
    assert provider.get_metadata("KO").is_synthetic
    assert all(asset.is_synthetic for asset in provider.search("ko"))


def test_get_metadata_rereads_the_data_type_column(tmp_path):
    (tmp_path / "KO.csv").write_text("date,close,tipo_datos\n2020-01-02,1,SINTETICO\n")
    (tmp_path / "KO.meta.json").write_text(META.model_dump_json(), encoding="utf-8")
    assert CSVProvider(tmp_path).get_metadata("KO").is_synthetic


# --------------------------------------------------------------------------- metadatos en español
# Hallazgo de la revisión: tracebacks de pydantic en inglés ante metadatos inválidos.


@pytest.mark.parametrize(
    "data, words",
    [
        (
            {"symbol": "KO", "name": "KO", "currency": "US", "asset_class": "accion"},
            ["«currency» (moneda)", "«US»", "3 letras"],
        ),
        (
            {"symbol": "KO", "name": "KO", "currency": "USD", "asset_class": "acciones"},
            ["«asset_class» (clase de activo)", "«acciones»", "accion, etf, indice"],
        ),
        (
            {
                "symbol": "KO",
                "name": "KO",
                "currency": "USD",
                "asset_class": "etf",
                "price_type": "x",
            },
            ["«price_type» (tipo de precio)", "«x»", "cierre_ajustado, cierre, sintetico"],
        ),
        (
            {
                "symbol": "KO",
                "name": "KO",
                "currency": "USD",
                "asset_class": "etf",
                "origin": "REAL",
            },
            ["«origin»", "«REAL»", "HISTORICO, SINTETICO"],
        ),
        ({"name": "KO", "currency": "USD", "asset_class": "etf"}, ["falta el campo «symbol»"]),
        (
            {"symbol": "KO", "name": "KO", "currency": "USD", "asset_class": "etf", "seed": "dos"},
            ["«seed» (semilla)", "«dos»", "entero"],
        ),
        ('{"symbol": "KO",\n  "name": ', ["no es un JSON válido", "línea 2"]),
        (b"[1, 2]", ["objeto JSON"]),
        (b"\xff\xfe\x00", ["UTF-8"]),
    ],
)
def test_parse_metadata_errors_are_spanish_data_errors(data, words):
    with pytest.raises(DataError) as exc_info:
        parse_metadata(data, source="KO.meta.json")
    err = exc_info.value
    assert err.code == "CSV_METADATOS_INVALIDOS"
    assert "«KO.meta.json»" in err.message
    for word in words:
        assert word in err.message
    for english in ("Input should", "Field required", "validation error", "Invalid JSON"):
        assert english not in err.message


def test_build_metadata_errors_and_tolerant_enum_values():
    with pytest.raises(DataError) as exc_info:
        build_metadata(symbol="KO", name="KO", currency="dólares", asset_class="accion")
    assert exc_info.value.code == "CSV_METADATOS_INVALIDOS"
    assert "«dólares»" in exc_info.value.message and "ISO" in exc_info.value.message
    meta = build_metadata(
        symbol="KO", name="KO", currency="usd", asset_class="Acción", price_type="CIERRE"
    )
    assert meta.asset_class == AssetClass.EQUITY and meta.price_type == PriceType.CLOSE
    assert meta.currency == "USD"
    sidecar = parse_metadata(meta.model_dump_json().encode("utf-8-sig"))
    assert sidecar == meta


def test_damaged_sidecar_is_skipped_but_named_in_the_error(tmp_path):
    provider = CSVProvider(tmp_path)
    provider.register(CONTENT, META)
    (tmp_path / "PEP.csv").write_text(CONTENT, encoding="utf-8")
    (tmp_path / "PEP.meta.json").write_text('{"symbol": "PEP", "name"', encoding="utf-8")
    assert provider.list_symbols() == ["KO"]  # un sidecar dañado no impide usar los demás
    with pytest.raises(ProviderError) as exc_info:
        provider.get_history("PEP", date(2020, 1, 1), date(2020, 12, 31))
    err = exc_info.value
    assert err.code == "SIMBOLO_SIN_DATOS"
    assert "PEP.meta.json" in err.message and "JSON válido" in err.message
    assert err.details["metadatos_danados"] == ["PEP.meta.json"]


# --------------------------------------------------------------------------- semilla


def test_seed_is_recorded_and_implies_synthetic_data(tmp_path):
    meta = build_metadata(symbol="SINT-X", name="X", currency="USD", asset_class="accion", seed=7)
    assert meta.is_synthetic and meta.price_type == PriceType.SYNTHETIC
    s = parse_csv(CONTENT, meta)
    assert s.meta.seed == 7 and s.is_synthetic
    provider = CSVProvider(tmp_path)
    provider.register(CONTENT, meta)
    assert provider.get_history("SINT-X", date(2020, 1, 1), date(2020, 12, 31)).meta.seed == 7
    assert parse_csv(CONTENT, META).meta.seed is None


# --------------------------------------------------------------------------- resubir y leer a la vez

CSV_V1 = "date,close\n2020-01-01,10\n2020-01-02,11\n2020-01-03,12\n"
CSV_V2 = "date,close\n2020-01-01,20\n2020-01-02,21\n2020-01-03,22\n"


def test_reupload_never_leaves_the_symbol_missing(tmp_path, monkeypatch):
    """Regresión: register borraba el CSV del símbolo ANTES de escribir el nuevo, y una lectura
    simultánea fallaba (500 FileNotFoundError o un 404 «Disponibles: ninguno»)."""
    import mrlab.data.providers.csv_provider as module

    provider = CSVProvider(tmp_path)
    provider.register(CSV_V1, META)
    real_write = module._write_atomic
    seen: list[list[str]] = []

    def spy(path, payload):  # en cada escritura, el símbolo debe seguir disponible y legible
        seen.append(provider.list_symbols())
        provider.get_history("KO", date(2020, 1, 1), date(2020, 1, 3))
        real_write(path, payload)

    monkeypatch.setattr(module, "_write_atomic", spy)
    provider.register(CSV_V2, META)
    assert seen and all(symbols == ["KO"] for symbols in seen)
    assert (
        provider.get_history("KO", date(2020, 1, 1), date(2020, 1, 3)).data["close"].iloc[0] == 20
    )
    assert sorted(p.name for p in tmp_path.iterdir()) == ["KO.csv", "KO.meta.json"]


def test_reupload_as_synthetic_moves_the_file_after_publishing(tmp_path):
    provider = CSVProvider(tmp_path)
    provider.register(CSV_V1, META)
    provider.register(CSV_V2, META, filename="SINTETICO_ko.csv")
    names = sorted(p.name for p in tmp_path.iterdir())
    assert names == ["SINTETICO_KO.csv", "SINTETICO_KO.meta.json"]
    assert provider.get_metadata("KO").origin == DataOrigin.SYNTHETIC


def test_file_replaced_while_reading_is_retried(tmp_path, monkeypatch):
    provider = CSVProvider(tmp_path)
    provider.register(CSV_V1, META)
    real_load = CSVProvider._load
    calls = {"n": 0}

    def flaky(self, csv_path, meta):
        calls["n"] += 1
        if calls["n"] == 1:
            raise FileNotFoundError(csv_path)
        return real_load(self, csv_path, meta)

    monkeypatch.setattr(CSVProvider, "_load", flaky)
    series = provider.get_history("KO", date(2020, 1, 1), date(2020, 1, 3))
    assert series.meta.n_obs == 3 and calls["n"] == 2


def test_concurrent_reupload_and_read(tmp_path):
    import threading
    import time

    provider = CSVProvider(tmp_path)
    provider.register(CSV_V1, META)
    errors: list[BaseException] = []
    stop = time.monotonic() + 1.5

    def writer():
        i = 0
        while time.monotonic() < stop:
            provider.register(CSV_V1 if i % 2 else CSV_V2, META)
            i += 1

    def reader():
        while time.monotonic() < stop:
            try:
                provider.get_history("KO", date(2020, 1, 1), date(2020, 1, 3))
            except BaseException as exc:  # noqa: BLE001 - se informa abajo
                errors.append(exc)

    threads = [threading.Thread(target=writer)] + [
        threading.Thread(target=reader) for _ in range(3)
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == []
