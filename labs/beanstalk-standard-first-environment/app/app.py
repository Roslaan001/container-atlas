# A tiny web app for the lab. It answers on the port in $PORT, which Beanstalk Cluster sets from the
# service-port option (8080 by default). APP_VERSION is baked into each image at build time.
# Set WRONG_PORT=1 to make it listen on the wrong port: the "bad release" in step 6.
import json, os, socket
from http.server import BaseHTTPRequestHandler, HTTPServer

VERSION = os.environ.get("APP_VERSION", "unknown")
PORT = int(os.environ.get("PORT", "8080"))
if os.environ.get("WRONG_PORT") == "1":
    PORT = 5000

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"app": "orders", "version": VERSION, "pod": socket.gethostname()}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} {fmt % args}", flush=True)

print(f"orders {VERSION} listening on port {PORT}", flush=True)
HTTPServer(("", PORT), Handler).serve_forever()
