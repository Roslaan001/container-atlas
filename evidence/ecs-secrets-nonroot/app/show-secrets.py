# Prints facts about the secrets it received, never the values themselves.
import hashlib, os, time
def fp(v): return hashlib.sha256(v.encode()).hexdigest()[:8] if v else "-"
for i in range(int(os.environ.get("ROUNDS", "1"))):
    pw, url = os.environ.get("DB_PASSWORD"), os.environ.get("API_URL")
    print(f"DB_PASSWORD set={pw is not None} length={len(pw or '')} sha256-prefix={fp(pw)}; API_URL set={url is not None} sha256-prefix={fp(url)}", flush=True)
    time.sleep(int(os.environ.get("EVERY", "0")))
