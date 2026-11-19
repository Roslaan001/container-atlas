import platform

def handler(event, context):
    return {"service": "orders-api", "machine": platform.machine()}
