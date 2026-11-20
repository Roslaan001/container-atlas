import os, time

batches = int(os.environ.get("BATCHES", "40"))
print("report-worker starting, loading dataset", flush=True)
rows = []
for batch in range(1, batches + 1):
    rows.append(bytearray(8 * 1024 * 1024))  # 8 MiB per batch
    print(f"loaded batch {batch} ({batch*8} MiB in memory)", flush=True)
    time.sleep(0.1)
print("dataset loaded, generating report", flush=True)
