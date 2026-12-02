"""Tests for the small shared helpers: ids, responses, config, logger."""

import json

import pytest

from common.config import get_settings
from common.ids import is_valid_id, new_id
from common.logger import get_logger
from common.responses import error, no_content, ok


def test_ids_are_unique_valid_and_time_sortable():
    ids = [new_id(now_ms=1_700_000_000_000 + i) for i in range(50)]
    assert len(set(ids)) == 50
    assert all(is_valid_id(i) for i in ids)
    assert ids == sorted(ids)
    assert len(new_id()) == 26


@pytest.mark.parametrize("bad", ["", "short", "0" * 25 + "U", "0" * 27, "../../etc/passwd"])
def test_is_valid_id_rejects_bad_values(bad):
    assert not is_valid_id(bad)


def test_ok_response_shape(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGIN", "https://d123.cloudfront.net")
    resp = ok(201, {"qrId": "abc"})
    assert resp["statusCode"] == 201
    assert resp["headers"]["Access-Control-Allow-Origin"] == "https://d123.cloudfront.net"
    assert json.loads(resp["body"]) == {"qrId": "abc"}


def test_error_response_shape():
    resp = error(400, "VALIDATION_ERROR", "bad", [{"field": "type", "message": "x"}])
    body = json.loads(resp["body"])
    assert resp["statusCode"] == 400
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert body["error"]["details"][0]["field"] == "type"
    assert "details" not in json.loads(error(404, "NOT_FOUND", "nope")["body"])["error"]


def test_no_content():
    assert no_content()["statusCode"] == 204


def test_settings_defaults_and_overrides(monkeypatch):
    s = get_settings()
    assert s.max_payload_chars == 1000 and s.ttl_days == 90
    monkeypatch.setenv("TTL_DAYS", "7")
    assert get_settings().ttl_days == 7
    monkeypatch.setenv("TTL_DAYS", "seven")
    with pytest.raises(RuntimeError):
        get_settings()


def test_logger_emits_json(capsys):
    log = get_logger("test")
    log.info("qr_created", qrId="X1", type="wifi", durationMs=12)
    line = capsys.readouterr().out.strip().splitlines()[-1]
    entry = json.loads(line)
    assert entry["msg"] == "qr_created"
    assert entry["qrId"] == "X1" and entry["level"] == "INFO"
    assert entry["ts"].endswith("Z")
