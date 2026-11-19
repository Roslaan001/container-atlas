import signal, sys, time
def on_sigterm(signum, frame):
    print("SIGTERM received, finishing in-flight work and exiting", flush=True)
    sys.exit(0)
signal.signal(signal.SIGTERM, on_sigterm)
print("api ready", flush=True)
while True:
    time.sleep(1)
