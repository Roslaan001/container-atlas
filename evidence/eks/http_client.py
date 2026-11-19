# Sends one HTTP GET to each TARGETS entry (host:port/path, comma-separated) and reports what happened.
import os, time, urllib.request
for target in os.environ["TARGETS"].split(","):
    url = f"http://{target}"
    t = time.perf_counter()
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            result = f"HTTP {r.status} {r.read(60).decode().strip()}"
    except Exception as e:
        reason = getattr(e, "reason", e)
        result = f"{type(e).__name__}: {reason}"
    print(f"{target:<44} {(time.perf_counter()-t)*1000:6.0f} ms  {result}", flush=True)
