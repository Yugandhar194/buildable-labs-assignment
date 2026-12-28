# Architecture decisions

## 1. FastAPI + PostgreSQL/PostGIS
**Chosen:** FastAPI with psycopg 3 and PostgreSQL 16 + PostGIS.  
**Alternatives:** Node/Express, MongoDB, hosted Supabase.  
**Trade-off:** A relational database gives transactional order/driver assignment and native geography indexes. A local PostGIS container is reproducible and avoids paid services.

## 2. WebSockets for live events
**Chosen:** A small WebSocket broadcast channel for location, order and incident events.  
**Alternatives:** MQTT/Mosquitto, Server-Sent Events.  
**Trade-off:** WebSockets fit browser dashboards and keep the local setup simple. For multiple API replicas, replace the in-process connection set with Redis pub/sub or MQTT; the current broadcast is single-process.

## 3. Concurrency control
**Chosen:** Conditional SQL updates with availability predicates and a transaction. The driver row is changed from available to assigned only if it is still available.  
**Alternatives:** Application mutex, distributed lock.  
**Trade-off:** Database state is the source of truth; application locks would fail across workers. The integration test fires 20 concurrent assignment requests and asserts exactly one success.

## 4. Map and routing
**Chosen:** MapLibre GL with public OpenStreetMap-derived basemap. The simulator requests OSRM driving-route GeoJSON and falls back to a deterministic interpolated path if the public demo endpoint is unavailable.  
**Alternatives:** Google Maps, Mapbox, Leaflet.  
**Trade-off:** MapLibre is open-source and no key is required. Public tile/routing endpoints have fair-use and availability limits; production should self-host or use a permitted provider.

## 5. AI and explainability
**Chosen:** Deterministic recommendation scoring and database-grounded copilot responses as the no-key baseline. The ranking returns ETA, distance and a human-readable reason.  
**Alternatives:** Ollama local model, Gemini/Groq free tiers.  
**Trade-off:** A local deterministic baseline always runs offline and never hallucinates. An LLM can be added behind the same interface, but should only summarize retrieved rows and must not invent facts.

## 6. Voice notes
**Chosen:** Browser speech-to-text where supported, with typed-text fallback. Incident extraction is deterministic keyword/number parsing.  
**Alternatives:** Hosted Whisper.  
**Trade-off:** No paid API or audio upload is needed. Browser speech recognition support varies by browser; typed notes work everywhere.

## 7. Measurement honesty
The README reports commands and a result template. Latency, maximum driver count and comparison outcomes must be measured on the evaluator's laptop. The simulator's comparison mode is explicitly a synthetic benchmark, not a claim about real-world traffic or a measured production advantage.
