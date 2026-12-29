# Live Fleet Dispatch Console

BuildableLabs Full-Stack Engineer assessment — real-time delivery fleet, dispatch map, PostGIS persistence, driver simulator and operations copilot.

## Start everything

Requirements: Docker Desktop / Docker Engine with Compose, 4 GB RAM, ports 5173/5432/8000 free.

```bash
docker compose up --build
```

For optional local LLM answers, run `docker compose --profile local-ai up --build -d`, then `docker compose exec ollama ollama pull qwen2.5:0.5b`. Without that profile, the copilot uses a deterministic live-database fallback.

Open **http://localhost:5173** (dispatcher), **http://localhost:8000/docs** (API), **http://localhost:8000/health** (health). On first boot the API automatically seeds 50 Pune-area drivers and 32 orders. Run `curl -X POST http://localhost:8000/seed` to reset deterministic demo data.

## Simulator commands

Run the simulator container with the tools profile:

```bash
# Normal deterministic shift (50 drivers, GPS ticks, drops and jitter)
docker compose run --rm simulator shift --speedup 10

# Same fixed scenario, AI-style scoring vs nearest-driver baseline
docker compose run --rm simulator compare

# Measure GPS-to-WebSocket p50/p95 latency (100 updates)
docker compose run --rm --entrypoint python simulator latency.py

# Scale test; increase count until laptop/database limits are reached
docker compose run --rm simulator scale --drivers 500
docker compose run --rm simulator scale --drivers 1000
```

Run locally instead with Python 3.12: `pip install -r simulator/requirements.txt`, then `python simulator/cli.py shift`, `python simulator/cli.py compare`, or `python simulator/cli.py scale --drivers 500`. Set `API_URL` if the API is not on localhost:8000.

## Features and reproduction

1. **Live map and zones:** start Compose; the map displays the seeded Pune fleet, delivery pins and five zone overlays. Select a driver to draw its stored last-30-minute GPS trail.
2. **GPS stream and history:** run `shift` in another terminal. The simulator posts location samples; API broadcasts WebSocket events and persists every accepted fix in `location_history`. Driver history is available at `GET /drivers/{id}/history` for the last 30 minutes.
3. **Order lifecycle:** create an order in the UI; assign an available driver from its queue row; API transitions created → assigned. Open `/?driver=D001` in another tab to accept/reject within 30 seconds, then update pickup/delivery status. Use `POST /orders/{id}/status` with `{"status":"picked_up"}` then `{"status":"delivered"}`.
4. **Concurrency:** `docker compose exec backend pytest -q` fires 20 simultaneous assignment attempts for one driver. Exactly one request should return 200; the other requests return 409.
5. **AI recommendations:** choose **AI suggest** on an unassigned order. The top three available drivers include geodesic distance, estimated ETA and reason. These are deterministic and key-free.
6. **Ops copilot:** open AI copilot and ask about at-risk orders, zone availability or order status counts. Responses are built from database rows only.
7. **Incidents:** select a driver, enter "Heavy traffic, 15 minute delay", submit. The incident is classified and assigned orders' ETAs are incremented.
8. **Driver mobile workflow:** Open `/?driver=D001` in a second tab for the responsive driver view. It shows pending assignments, enforces a 30-second accept/reject window, supports pickup/delivery updates and browser speech-to-text with typed fallback.
9. **Offline mode:** the driver console queues status/acceptance updates in local storage and replays them in FIFO order after reconnecting. The simulator also persists failed GPS submissions and replays them before the next shift. Dispatcher WebSockets replay missed events from a durable `event_log` after reconnecting.

## Automated checks

```bash
docker compose exec backend pytest -q
docker compose run --rm simulator compare
docker compose run --rm --entrypoint python simulator latency.py
```

## Measured results — fill after running on the target laptop

Do not copy assumed numbers into an assessment. Record the machine, Docker version, driver count, test duration and raw output.

| Metric | Measurement method | Result |
|---|---|---|
| GPS update latency | `docker compose run --rm --entrypoint python simulator latency.py` (100 samples) | TODO: run on target laptop |
| Driver-count limit | increase `scale --drivers N` until first error or p95 exceeds 2 s; note first failing component | TODO: run on target laptop |
| ETA/zone heuristic vs nearest | deterministic 32-order scenario, 50 drivers, 8–18 min deadlines | Nearest: 31/32 on time (96.9%), 34.13 km. ETA/zone score: 31/32 on time (96.9%), 34.52 km. The heuristic used 0.39 km more; nearest wins this scenario. |

The comparison script uses a repeatable synthetic scenario and explicitly reports that it is not a real-traffic benchmark. The recommendation engine is an explainable ETA/zone heuristic. The copilot can use the free local Ollama model `qwen2.5:0.5b` when enabled; otherwise it uses a deterministic live-database fallback. Its response always includes the underlying database records. Do not claim an AI advantage unless the output supports it.

## Project structure

- `/web` — React + MapLibre dispatcher interface
- `/backend` — FastAPI, WebSockets, PostgreSQL/PostGIS schema and API
- `/simulator` — deterministic Python simulator and comparison/scale commands
- `DECISIONS.md` — architecture trade-offs
- `PROMPTS.md` — prompt-sharing document
- `DEMO_SCRIPT.md` — five-minute demo recording plan

## Remaining measurements

- Run the latency and scale commands on the target laptop and paste the exact machine/Docker version and raw output into the measurement table.
- The public OSRM demo endpoint is used for real-road geometry, with a deterministic local fallback if it is unavailable.
