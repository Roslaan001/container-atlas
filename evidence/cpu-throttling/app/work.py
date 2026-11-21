# Runs N worker processes (WORKERS, default 1), each doing the same fixed amount of CPU work, and
# reports wall time, CPU time used and the cgroup's throttling counters. Works with cgroup v2 and v1.
import os, time, multiprocessing as mp

def burn(_):
    x = 0
    for i in range(6_000_000):
        x += i * i
    return x

def read(path):
    try:
        return open(path).read().strip()
    except OSError:
        return None

def kv(text):
    return {k: int(v) for k, v in (line.split() for line in text.splitlines())} if text else {}

def sample():
    if read("/sys/fs/cgroup/cpu.max") is not None:  # cgroup v2
        s = kv(read("/sys/fs/cgroup/cpu.stat"))
        return {"version": "v2", "limit": read("/sys/fs/cgroup/cpu.max"),
                "usage_ms": s["usage_usec"] / 1000, "periods": s.get("nr_periods", 0),
                "throttled": s.get("nr_throttled", 0), "throttled_ms": s.get("throttled_usec", 0) / 1000}
    base = "/sys/fs/cgroup/cpu,cpuacct" if os.path.isdir("/sys/fs/cgroup/cpu,cpuacct") else "/sys/fs/cgroup/cpu"
    s = kv(read(f"{base}/cpu.stat"))
    usage = read(f"{base}/cpuacct.usage") or read("/sys/fs/cgroup/cpuacct/cpuacct.usage")
    return {"version": "v1", "limit": f"{read(f'{base}/cpu.cfs_quota_us')} {read(f'{base}/cpu.cfs_period_us')}",
            "usage_ms": int(usage) / 1e6 if usage else float("nan"), "periods": s.get("nr_periods", 0),
            "throttled": s.get("nr_throttled", 0), "throttled_ms": s.get("throttled_time", 0) / 1e6}

if __name__ == "__main__":
    n = int(os.environ.get("WORKERS", "1"))
    # PIN=k restricts this process and its workers to the first k visible CPUs.
    pin = int(os.environ.get("PIN", "0"))
    if pin:
        os.sched_setaffinity(0, sorted(os.sched_getaffinity(0))[:pin])
    b = sample(); t = time.perf_counter()
    with mp.Pool(n) as p:
        p.map(burn, range(n))
    wall = (time.perf_counter() - t) * 1000; a = sample()
    print(f"cgroup {a['version']} limit={a['limit']:<14} workers={n} pin={pin or '-'} wall={wall:6.0f} ms  cpu_used={a['usage_ms']-b['usage_ms']:6.0f} ms  "
          f"periods={a['periods']-b['periods']:3d} throttled_periods={a['throttled']-b['throttled']:3d} "
          f"throttled_time={a['throttled_ms']-b['throttled_ms']:6.0f} ms", flush=True)
