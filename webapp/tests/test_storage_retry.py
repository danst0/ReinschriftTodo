"""Retry of WebDAV reads answered with 425 Too Early (OpenCloud postprocessing)."""

from app.services import storage


class _Resp:
    def __init__(self, status: int):
        self.status_code = status


def _fake(statuses):
    calls = []

    def method(url, **kwargs):
        calls.append(url)
        return _Resp(statuses[len(calls) - 1])

    return method, calls


def test_too_early_is_retried_until_ready(monkeypatch):
    monkeypatch.setattr(storage.time, "sleep", lambda _s: None)
    method, calls = _fake([425, 425, 200])
    resp = storage._request_retrying_too_early(method, "http://x/todo.md", timeout=1)
    assert resp.status_code == 200
    assert len(calls) == 3


def test_lasting_too_early_is_returned(monkeypatch):
    monkeypatch.setattr(storage.time, "sleep", lambda _s: None)
    method, calls = _fake([425] * 4)
    resp = storage._request_retrying_too_early(method, "http://x/todo.md")
    assert resp.status_code == 425
    assert len(calls) == 1 + len(storage.TOO_EARLY_DELAYS)


def test_other_errors_are_not_retried(monkeypatch):
    monkeypatch.setattr(storage.time, "sleep", lambda _s: None)
    method, calls = _fake([404, 200])
    resp = storage._request_retrying_too_early(method, "http://x/todo.md")
    assert resp.status_code == 404
    assert len(calls) == 1
