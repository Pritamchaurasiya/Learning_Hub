import json

from django.http import HttpResponse
from django.test import RequestFactory

from apps.core.middleware import InputSanitizationMiddleware


def _run(body: dict, path: str = "/api/v1/notes/"):
    rf = RequestFactory()
    captured = {}

    def view(request):
        captured["body"] = json.loads(request.body.decode("utf-8"))
        return HttpResponse("ok")

    mw = InputSanitizationMiddleware(view)
    request = rf.post(path, data=json.dumps(body), content_type="application/json")
    response = mw(request)
    assert response.status_code == 200
    return captured["body"]


def test_preserves_math_and_prose_words_ending_in_on():
    payload = {
        "text": "constant = 5, position = 0, component = x, money = 10, python = 3, version = 2"
    }
    assert _run(payload) == payload


def test_strips_inline_event_handlers():
    result = _run({"text": '<img src=x onerror=alert(1)> <div ONCLICK = "bad()">hi</div>'})
    assert "onerror=" not in result["text"].lower()
    assert "onclick" not in result["text"].lower()
    assert "hi" in result["text"]


def test_strips_script_and_javascript_protocol():
    result = _run({"text": "<script>alert(1)</script>javascript:void(0) ok"})
    assert "<script>" not in result["text"].lower()
    assert "javascript:" not in result["text"].lower()
    assert "ok" in result["text"]


def test_exempt_path_is_untouched():
    payload = {"text": "<script>alert(1)</script>"}
    assert _run(payload, path="/admin/edit/") == payload
