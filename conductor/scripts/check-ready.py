"""Probe the local worker without following an HTTPS redirect or a SPA fallback."""

import json
import os
from http.client import HTTPConnection

host = os.getenv("RENDER_EXTERNAL_HOSTNAME") or os.getenv("ALLOWED_HOSTS", "localhost").split(",")[0].strip()
connection = HTTPConnection("127.0.0.1", int(os.getenv("PORT", "8000")), timeout=4)
connection.request("GET", "/health/ready/", headers={"Host": host, "X-Forwarded-Proto": "https"})
response = connection.getresponse()
if response.status != 200 or json.load(response).get("status") != "ready":
    raise SystemExit(1)
