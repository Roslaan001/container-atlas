import json, os, time

STARTED = time.time()
print(f"orders-fn v2 initialising", flush=True)
# Version 2 uses pandas for a summary. Importing it at module level runs during every cold start.
import pandas as pd
print(f"pandas {pd.__version__} imported in {time.time() - STARTED:.2f}s", flush=True)

def handler(event, context):
    orders = event.get("orders", [{"id": 1, "total": 42.0}, {"id": 2, "total": 8.5}])
    df = pd.DataFrame(orders)
    return {
        "version": "v2",
        "orders": int(df.shape[0]),
        "total": float(df["total"].sum()),
        "environment_age_seconds": round(time.time() - STARTED, 1),
    }
