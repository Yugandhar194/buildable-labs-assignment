# Five-minute demo recording plan

Keep the recording under five minutes. Start with a clean `docker compose up --build` session and a seeded database.

1. **0:00–0:35 — Startup and architecture:** show the root README, folder structure, running containers, and the dispatcher dashboard.
2. **0:35–1:20 — Live fleet:** show 50 drivers, five zone overlays and the live map. Run `docker compose run --rm simulator shift --speedup 10` in a terminal; show moving markers and select a driver to reveal the recent GPS trail.
3. **1:20–2:05 — Dispatch lifecycle:** create an order, assign a driver, open `/?driver=D001` in a second tab, accept the assignment, mark picked up and delivered.
4. **2:05–2:45 — Concurrency:** run `docker compose exec backend pytest -q` and show the 20-request test passing with exactly one successful assignment.
5. **2:45–3:45 — AI operations:** show top-three driver suggestions with reasons, ask the copilot an at-risk/zone question, then send a driver note such as "Heavy traffic, 15 minute delay" and show the ETA update.
6. **3:45–4:35 — Evaluation:** run `docker compose run --rm simulator compare` and `docker compose run --rm simulator scale --drivers 500`. Show actual terminal output, not invented benchmark labels.
7. **4:35–5:00 — Trade-offs:** briefly point to DECISIONS.md and call out Phase 3 offline replay as a remaining bonus item.

Do not show placeholder TODO benchmark results as if they were measured. Capture the actual laptop, Docker and command output in the recording.
