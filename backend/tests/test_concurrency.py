import asyncio, os, uuid
import httpx
import pytest

BASE = os.getenv("TEST_API_URL", "http://localhost:8000")

@pytest.mark.asyncio
async def test_twenty_dispatchers_cannot_claim_one_driver():
    # Integration test: run against the docker-compose PostGIS API after seeding.
    async with httpx.AsyncClient(base_url=BASE, timeout=20) as client:
        await client.post("/seed")
        orders = await client.get("/orders")
        order_ids = [o["id"] for o in orders.json()[:20]]
        driver_id = "D001"
        results = await asyncio.gather(*[
            client.post(f"/orders/{oid}/assign", json={"driver_id":driver_id})
            for oid in order_ids
        ])
        successes = [r for r in results if r.status_code == 200]
        assert len(successes) == 1, [(r.status_code,r.text) for r in results]
