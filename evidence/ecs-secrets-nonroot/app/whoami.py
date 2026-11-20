import os, socket
print(f"uid={os.getuid()} gid={os.getgid()} home={os.environ.get('HOME')}", flush=True)
for path in ["/tmp/probe", "/probe", "/root/probe"]:
    try:
        open(path, "w").write("x"); print(f"write {path}: ok", flush=True)
    except OSError as e:
        print(f"write {path}: {e.__class__.__name__}: {e.strerror}", flush=True)
for port in [80, 8080]:
    s = socket.socket()
    try:
        s.bind(("0.0.0.0", port)); print(f"bind port {port}: ok", flush=True)
    except OSError as e:
        print(f"bind port {port}: {e.__class__.__name__}: {e.strerror}", flush=True)
    finally:
        s.close()
