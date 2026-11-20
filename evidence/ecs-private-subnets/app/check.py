# Runs in a private subnet. If it prints anything, the image was pulled and the logs work.
import socket, time, urllib.request
print("task started: image pulled, logs delivered", flush=True)
for url in ["https://example.com/", "https://pypi.org/simple/"]:
    t = time.time()
    try:
        urllib.request.urlopen(url, timeout=8).read(64)
        print(f"reach {url}: ok", flush=True)
    except Exception as e:
        print(f"reach {url}: failed after {time.time()-t:.1f}s ({e.__class__.__name__})", flush=True)
