# A tiny HTTP service: /healthz and /orders answer 200, everything else 404.
# STARTUP_DELAY (seconds) simulates an application that takes a while to become ready.
import json, os, time
from http.server import BaseHTTPRequestHandler, HTTPServer

delay = int(os.environ.get("STARTUP_DELAY", "0"))
print(f"orders-api starting (startup work takes {delay}s)", flush=True)
time.sleep(delay)

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/healthz" or path.endswith("/orders"):
            body, code = json.dumps({"status": "ok"}).encode(), 200
        else:
            body, code = b'{"error": "not found"}', 404
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, fmt, *args):
        print(f"{self.address_string()} {fmt % args}", flush=True)

print("orders-api listening on :8080", flush=True)
HTTPServer(("", 8080), Handler).serve_forever()
