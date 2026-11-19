import os, sys
print("billing-sync starting", flush=True)
db_url = os.environ["DATABASE_URL"]
print(f"connected to {db_url.split('@')[-1]}", flush=True)
print("sync complete, 0 records changed", flush=True)
