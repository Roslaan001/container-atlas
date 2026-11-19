import json, os, time

# Code at module level runs once per execution environment, during the cold start ("Init").
STARTED = time.time()
print(f"orders-fn v1 initialising", flush=True)

def handler(event, context):
    orders = event.get("orders", [{"id": 1, "total": 42.0}, {"id": 2, "total": 8.5}])
    total = sum(o["total"] for o in orders)
    return {
        "version": "v1",
        "orders": len(orders),
        "total": total,
        "environment_age_seconds": round(time.time() - STARTED, 1),
    }
