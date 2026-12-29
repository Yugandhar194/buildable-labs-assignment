import json
import threading
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

lock = threading.Lock()
now = lambda: datetime.now(timezone.utc)


def seed():
    drivers = []
    for i in range(50):
        drivers.append({
            "id": f"D{i + 1:03}", "name": f"Driver {i + 1:02}",
            "status": "available", "zone": ["North", "South", "East", "West", "Central"][i % 5],
            "lat": 18.470 + (i % 10) * 0.008, "lon": 73.850 + (i // 10) * 0.009,
            "heading": 90, "speed_kph": 28, "updated_at": now().isoformat(),
        })
    orders = []
    for i in range(32):
        orders.append({
            "id": f"O{i + 1:03}", "customer": f"Customer {i + 1:02}",
            "zone": ["North", "South", "East", "West"][i % 4],
            "lat": 18.475 + (i % 8) * 0.012, "lon": 73.855 + (i // 8) * 0.014,
            "deadline": (now() + timedelta(minutes=35 + i % 5 * 8)).isoformat(),
            "status": "created", "driver_id": None, "eta": None,
            "assigned_at": None, "accepted_at": None,
        })
    return {"drivers": drivers, "orders": orders, "incidents": [], "history": {}}


state = seed()


class Handler(BaseHTTPRequestHandler):
    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")

    def response(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def data(self):
        length = int(self.headers.get("Content-Length", "0"))
        return json.loads(self.rfile.read(length) or "{}")

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/health":
            return self.response(200, {"ok": True, "database": "Docker-free demo data"})
        if path == "/drivers":
            return self.response(200, state["drivers"])
        if path == "/orders":
            return self.response(200, state["orders"])
        if path == "/incidents":
            return self.response(200, state["incidents"])
        if path == "/zones":
            zones = []
            for name in ["North", "South", "East", "West", "Central"]:
                zones.append({
                    "zone": name,
                    "drivers": sum(d["zone"] == name for d in state["drivers"]),
                    "orders": sum(o["zone"] == name for o in state["orders"]),
                })
            return self.response(200, zones)
        if path.startswith("/drivers/") and path.endswith("/history"):
            driver_id = path.split("/")[2]
            return self.response(200, state["history"].get(driver_id, []))
        if path.startswith("/orders/") and path.endswith("/recommendations"):
            order_id = path.split("/")[2]
            order = next((o for o in state["orders"] if o["id"] == order_id), None)
            if not order:
                return self.response(404, {"detail": "Order not found"})
            available = [d for d in state["drivers"] if d["status"] == "available"]
            available.sort(key=lambda d: abs(d["lat"] - order["lat"]) + abs(d["lon"] - order["lon"]))
            return self.response(200, [{
                "driver_id": d["id"], "name": d["name"], "zone": d["zone"],
                "distance_km": round(abs(d["lat"] - order["lat"]) * 111, 2),
                "eta_minutes": 12, "reason": "Nearest available driver with live demo availability",
            } for d in available[:3]])
        return self.response(404, {"detail": "Not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        payload = self.data()
        if path == "/seed":
            global state
            state = seed()
            return self.response(200, {"drivers": 50, "orders": 32})
        if path == "/copilot":
            question = payload.get("question", "")
            active = [o for o in state["orders"] if o["status"] != "delivered"]
            data = [{"status": s, "count": sum(o["status"] == s for o in active)}
                    for s in sorted({o["status"] for o in active})]
            answer = f"{len(active)} active orders from the Docker-free demo dataset."
            return self.response(200, {"answer": answer, "data": data, "source": "local_demo"})
        if path == "/orders":
            order_id = f"O{int(now().timestamp() * 1000)}"
            order = {"id": order_id, "customer": payload.get("customer", "Walk-in"),
                     "zone": payload.get("zone", "Central"), "lat": payload.get("lat", 18.52),
                     "lon": payload.get("lon", 73.85),
                     "deadline": payload.get("deadline", (now() + timedelta(minutes=45)).isoformat()),
                     "status": "created", "driver_id": None, "eta": None,
                     "assigned_at": None, "accepted_at": None}
            state["orders"].append(order)
            return self.response(200, {"id": order_id, "status": "created"})
        if path.startswith("/orders/") and path.endswith("/assign"):
            order_id = path.split("/")[2]
            with lock:
                order = next((o for o in state["orders"] if o["id"] == order_id), None)
                driver = next((d for d in state["drivers"] if d["id"] == payload.get("driver_id")), None)
                if not order or order["status"] != "created" or not driver or driver["status"] != "available":
                    return self.response(409, {"detail": "Order or driver is no longer available"})
                order.update(status="assigned", driver_id=driver["id"], assigned_at=now().isoformat(),
                              eta=(now() + timedelta(minutes=15)).isoformat())
                driver["status"] = "assigned"
            return self.response(200, {"order_id": order_id, "status": "assigned"})
        if path.startswith("/orders/") and path.endswith("/respond"):
            order_id = path.split("/")[2]
            order = next((o for o in state["orders"] if o["id"] == order_id), None)
            if not order or order["driver_id"] != payload.get("driver_id"):
                return self.response(409, {"detail": "Assignment not found"})
            if payload.get("action") == "accept":
                order["accepted_at"] = now().isoformat()
            else:
                order.update(status="created", driver_id=None, assigned_at=None, accepted_at=None)
                next(d for d in state["drivers"] if d["id"] == payload.get("driver_id"))["status"] = "available"
            return self.response(200, {"order_id": order_id, "action": payload.get("action")})
        if path.startswith("/orders/") and path.endswith("/status"):
            order_id = path.split("/")[2]
            order = next((o for o in state["orders"] if o["id"] == order_id), None)
            if not order:
                return self.response(404, {"detail": "Order not found"})
            order["status"] = payload.get("status")
            if payload.get("status") == "delivered":
                next(d for d in state["drivers"] if d["id"] == order["driver_id"])["status"] = "available"
            return self.response(200, {"order_id": order_id, "status": order["status"]})
        if path.startswith("/drivers/") and path.endswith("/location"):
            driver_id = path.split("/")[2]
            driver = next((d for d in state["drivers"] if d["id"] == driver_id), None)
            if not driver:
                return self.response(404, {"detail": "Driver not found"})
            driver.update(lat=payload["lat"], lon=payload["lon"], heading=payload.get("heading", 0),
                          speed_kph=payload.get("speed_kph", 0), updated_at=now().isoformat())
            state["history"].setdefault(driver_id, []).append({
                "lat": payload["lat"], "lon": payload["lon"], "at": now().isoformat()
            })
            return self.response(200, {"ok": True})
        if path == "/incidents":
            incident = {"id": len(state["incidents"]) + 1, "driver_id": payload.get("driver_id"),
                        "order_id": payload.get("order_id"), "type": "operational_delay",
                        "description": payload.get("text", ""), "lat": payload.get("lat"),
                        "lon": payload.get("lon"), "delay_minutes": 15, "created_at": now().isoformat()}
            state["incidents"].insert(0, incident)
            return self.response(200, incident)
        return self.response(404, {"detail": "Not found"})

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    print("FleetOps Docker-free demo API: http://localhost:8000")
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
