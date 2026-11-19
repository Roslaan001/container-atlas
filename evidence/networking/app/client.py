# Tries to open a TCP connection to each TARGETS entry (host:port, comma-separated) and reports
# exactly what happened and how long it took.
import os, socket, time
for target in os.environ["TARGETS"].split(","):
    host, port = target.rsplit(":", 1)
    t = time.perf_counter()
    try:
        with socket.create_connection((host, int(port)), timeout=10) as c:
            result = f"connected: {c.recv(64).decode().strip()!r}"
    except Exception as e:
        result = f"{type(e).__name__}: {e}"
    print(f"{target:<32} {(time.perf_counter()-t)*1000:7.0f} ms  {result}", flush=True)
