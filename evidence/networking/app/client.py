# Tries to open a TCP connection to each TARGETS entry (host:port, comma-separated) and reports
# exactly what happened and how long it took. Connecting and reading are timed separately: a server that
# speaks first (like the fake database) sends a greeting, but an HTTPS server sends nothing until the client
# starts TLS, so waiting to read from it times out even though the connection worked.
import os, socket, time
for target in os.environ["TARGETS"].split(","):
    host, port = target.rsplit(":", 1)
    t = time.perf_counter()
    try:
        with socket.create_connection((host, int(port)), timeout=10) as c:
            connected = (time.perf_counter() - t) * 1000
            c.settimeout(3)
            try:
                result = f"connected in {connected:.0f} ms: {c.recv(64).decode().strip()!r}"
            except TimeoutError:
                result = f"connected in {connected:.0f} ms; the server sent nothing in 3 s (normal for HTTPS)"
    except Exception as e:
        result = f"{type(e).__name__}: {e}"
    print(f"{target:<32} {(time.perf_counter()-t)*1000:7.0f} ms  {result}", flush=True)
