"""Entradas de la API (revisión adversarial de la fase 2): números no finitos, fechas, límites de
listas, run_config.json con BOM y mensajes sin texto en inglés."""

from __future__ import annotations

import io
import json
import zipfile

import pytest
from api_support import pair_config

from mrlab.domain.errors import ConfigError
from mrlab.reporting.run_config import RunConfig, canonical_json, parse_run_config


def _error(response) -> dict:
    return response.json()["error"]


@pytest.mark.parametrize(
    "field", ["initial_capital", "stop_z", "max_holding_mult", "gross_exposure_target"]
)
def test_infinite_parameters_are_422_with_the_field(client, field) -> None:
    """Regresión: 1e999 pasaba gt=0 y fallaba después con 400 RUN_CONFIG_NO_SERIALIZABLE."""
    body = json.dumps(pair_config(strategy={field: 1}), ensure_ascii=False)
    body = body.replace(f'"{field}": 1', f'"{field}": 1e999')
    r = client.post("/api/backtest", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == 422
    err = _error(r)
    assert err["code"] == "PETICION_INVALIDA"
    assert {"campo": f"strategy.{field}", "motivo": "debe ser un número finito"} == {
        k: err["details"]["campos"][0][k] for k in ("campo", "motivo")
    }


def test_infinite_parameter_in_compare_is_rejected_before_the_job(client) -> None:
    body = json.dumps({"configs": [pair_config(strategy={"max_leverage": 1}), pair_config()]})
    body = body.replace('"max_leverage": 1', '"max_leverage": 1e999')
    r = client.post(
        "/api/backtest/compare", content=body, headers={"Content-Type": "application/json"}
    )
    assert r.status_code == 422 and _error(r)["code"] == "PETICION_INVALIDA"
    assert client.get("/api/jobs").json() == []


def test_infinite_parameter_in_a_study_patch_is_422(client) -> None:
    study_id = client.post("/api/studies", json={"config": pair_config()}).json()["study"]["id"]
    r = client.put(
        f"/api/studies/{study_id}/config",
        content='{"strategy": {"stop_z": 1e999}}',
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 422
    assert _error(r)["details"]["campos"][0]["campo"] == "strategy.stop_z"


def test_run_config_dates_are_validated_like_data_validate(client) -> None:
    """Regresión: la misma fecha mal escrita daba 400 FECHA_INVALIDA en /pairs/analyze y 422
    PETICION_INVALIDA en /data/validate; el esquema las declaraba como texto libre."""
    bad = pair_config()
    bad["pair"]["a"]["start"] = "2016-02-30"
    r = client.post("/api/pairs/analyze", json=bad)
    assert r.status_code == 422 and _error(r)["code"] == "PETICION_INVALIDA"
    (item,) = _error(r)["details"]["campos"]
    assert item["campo"] == "pair.a.start" and "AAAA-MM-DD" in item["motivo"]

    reversed_range = pair_config()
    reversed_range["pair"]["b"]["start"] = "2022-01-01"
    r = client.post("/api/backtest", json=reversed_range)
    assert r.status_code == 422 and "posterior" in _error(r)["message"]

    missing = pair_config()
    missing["pair"]["a"]["end"] = None
    r = client.post("/api/pairs/analyze", json=missing)
    assert r.status_code == 422 and "snapshot_id" in _error(r)["message"]

    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    start = schemas["SeriesRefIn"]["properties"]["start"]
    assert {"type": "string", "format": "date"} in start["anyOf"]


def test_list_lengths_are_bounded(client) -> None:
    """Regresión: test_history sin límite dejaba estudios de 40 MB que se copiaban a otros."""
    cfg = pair_config(test_history=["0" * 64] * 1001)
    r = client.post("/api/studies", json={"config": cfg})
    assert r.status_code == 422
    assert _error(r)["details"]["campos"][0]["campo"] == "config.test_history"
    long_symbol = pair_config("K" * 41, "PEP")
    assert client.post("/api/pairs/analyze", json=long_symbol).status_code == 422


def test_run_config_with_bom_is_accepted(client) -> None:
    """Regresión: un run_config.json guardado con BOM (editores de Windows) se rechazaba."""
    exported = client.post("/api/export", json={"config": pair_config()}).content
    with zipfile.ZipFile(io.BytesIO(exported)) as zf:
        data = zf.read("run_config.json")
    r = client.post(
        "/api/runs/replay",
        files={"file": ("run_config.json", b"\xef\xbb\xbf" + data, "application/json")},
    )
    assert r.status_code == 200 and r.content == exported


@pytest.mark.parametrize(
    ("content", "expected"),
    [
        (b"", "el archivo está vacío"),
        (b'{"a": 1,,}', "línea 1, columna 9"),
        ("{}".encode("utf-16"), "no está codificado en UTF-8"),
    ],
)
def test_run_config_read_errors_are_spanish(content, expected) -> None:
    with pytest.raises(ConfigError) as err:
        parse_run_config(content)
    message = err.value.message
    assert expected in message
    for english in ("Expecting", "codec", "BOM", "char "):
        assert english not in message


def test_non_finite_values_name_the_field_in_spanish() -> None:
    """Regresión: details.error copiaba «Out of range float values are not JSON compliant»."""
    cfg = RunConfig.model_validate(pair_config())
    bad = cfg.model_copy(update={"strategy": cfg.strategy.model_copy(update={"stop_z": 1e999})})
    with pytest.raises(ConfigError) as err:
        canonical_json(bad)
    assert err.value.details == {"campos": ["strategy.stop_z"]}
    assert "strategy.stop_z" in err.value.message


def test_csv_errors_have_no_english_details(client) -> None:
    r = client.post(
        "/api/data/csv",
        files={"file": ("x.csv", bytes(range(256)) * 10, "text/csv")},
        data={"symbol": "X", "currency": "USD", "asset_class": "accion", "price_type": "cierre"},
    )
    assert r.status_code == 422
    err = _error(r)
    assert err["code"] == "CSV_MAL_FORMADO"
    assert "error" not in err["details"]
    assert err["details"]["motivo"] in err["message"]
    assert "newline" not in json.dumps(err) and "unquoted" not in json.dumps(err)


# --------------------------------------------------------------------------- sin conexión


def _offline(fake_yahoo, monkeypatch) -> list[str]:
    from mrlab.domain.errors import ProviderError

    calls: list[str] = []

    def offline(symbol, start, end, interval="1d"):
        calls.append(symbol)
        raise ProviderError("Sin conexión (prueba).", code="ERROR_RED", details={"symbol": symbol})

    monkeypatch.setattr(fake_yahoo, "get_history", offline)
    return calls


def test_offline_load_tries_the_provider_once(client, fake_yahoo, monkeypatch) -> None:
    """Regresión: sin red, cada símbolo repetía los reintentos con espera (≈18 s por símbolo)."""
    span = {"provider": "yahoo", "start": "2016-01-04", "end": "2021-12-31"}
    assert client.post("/api/data/load", json={**span, "symbols": ["KO"]}).status_code == 200
    calls = _offline(fake_yahoo, monkeypatch)
    r = client.post("/api/data/load", json={**span, "symbols": ["PEP", "XOM", "CVX"]})
    assert r.status_code == 503 and calls == ["PEP"]
    # Lo que ya está en la caché se sigue cargando; el resto, sin volver a intentarlo.
    r = client.post("/api/data/load", json={**span, "symbols": ["PEP", "KO", "XOM"]})
    body = r.json()
    assert r.status_code == 200 and [s["asset"]["symbol"] for s in body["series"]] == ["KO"]
    assert [e["symbol"] for e in body["errors"]] == ["PEP", "XOM"]
    assert body["errors"][1]["error"]["details"]["no_intentado"] is True
    assert calls == ["PEP", "PEP"]


def test_offline_compare_job_tries_the_provider_once(client, app, fake_yahoo, monkeypatch) -> None:
    calls = _offline(fake_yahoo, monkeypatch)
    configs = [pair_config(), pair_config("XOM", "CVX"), pair_config("SPY", "IVV")]
    job_id = client.post("/api/backtest/compare", json={"configs": configs}).json()["job_id"]
    items = app.state.lab.jobs.wait(job_id, timeout=60).result["items"]
    assert [it["error"]["code"] for it in items] == ["ERROR_RED"] * 3
    assert calls == ["KO"]


def test_future_end_is_announced(client) -> None:
    r = client.post(
        "/api/data/load",
        json={"provider": "yahoo", "symbols": ["KO"], "start": "2016-01-04", "end": "2099-12-31"},
    )
    assert r.status_code == 200
    assert any("posterior a hoy" in n for n in r.json()["notices"])


@pytest.mark.parametrize("start", ["9999-01-01", "2263-01-01", "1800-01-01"])
def test_synthetic_start_out_of_range_is_422(client, start) -> None:
    """Regresión: start = 9999-01-01 daba 500 ERROR_INTERNO (fechas fuera del calendario)."""
    r = client.post("/api/data/synthetic", json={"start": start, "n_obs": 1500})
    assert r.status_code == 422 and _error(r)["code"] == "PETICION_INVALIDA"
    assert _error(r)["details"]["campos"][0]["campo"] == "start"
    assert client.post("/api/data/synthetic", json={"start": "2100-12-31"}).status_code == 200


def test_correlations_survive_a_series_without_global_overlap(client) -> None:
    """Regresión: si UNA serie no compartía fechas con todas, /correlations daba 422 completo,
    aunque cada par (y el par elegido) sí tenía fechas comunes."""
    series = [
        {"provider": "yahoo", "symbol": "KO", "start": "2016-01-04", "end": "2016-06-30"},
        {"provider": "yahoo", "symbol": "PEP", "start": "2016-01-04", "end": "2021-12-31"},
        {"provider": "yahoo", "symbol": "XOM", "start": "2017-01-02", "end": "2017-06-30"},
    ]
    r = client.post("/api/correlations", json={"series": series, "pair": [0, 1]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["normalized"]["dates"] == [] and any("base 100" in w for w in body["warnings"])
    assert body["nobs"][0][2] == 0 and body["pearson"][0][2] is None  # KO–XOM sin fechas
    assert body["nobs"][0][1] > 100 and body["returns"]["dates"]
    r = client.post("/api/correlations", json={"series": series, "pair": [0, 2]})
    assert r.status_code == 422  # el par elegido no tiene fechas comunes


def test_extreme_csv_prices_never_give_500(client) -> None:
    """Regresión: CSV con precios de orden 1e300 y spread en precio → 500 en /pairs/analyze,
    /backtest y /studies (KPSS de statsmodels)."""
    import numpy as np
    import pandas as pd

    idx = pd.bdate_range("2015-01-01", periods=1500)
    rng = np.random.default_rng(1)
    walk = np.exp(np.cumsum(rng.normal(0, 0.01, 1500))) * 50 * 1e300
    for sym, values in (("AA", walk * 1.01), ("BB", walk)):
        text = "date,close\n" + "\n".join(
            f"{d.date()},{float(v)!r}" for d, v in zip(idx, values, strict=True)
        )
        r = client.post(
            "/api/data/csv",
            files={"file": (f"{sym}.csv", text.encode(), "text/csv")},
            data={
                "symbol": sym,
                "currency": "USD",
                "asset_class": "accion",
                "price_type": "cierre",
            },
        )
        assert r.status_code == 200
    ref = {"provider": "csv", "start": "2015-01-01", "end": "2021-12-31"}
    cfg = {
        "pair": {"a": {**ref, "symbol": "AA"}, "b": {**ref, "symbol": "BB"}},
        "analysis": {"spread_type": "precio"},
    }
    r = client.post("/api/pairs/analyze", json=cfg)
    assert r.status_code == 200
    causes = [c["code"] for c in r.json()["analysis"]["causes"]]
    assert "CALCULO_NO_POSIBLE" in causes
    assert client.post("/api/backtest", json=cfg).status_code == 200
    assert client.post("/api/studies", json={"config": cfg}).status_code in (201, 422)
