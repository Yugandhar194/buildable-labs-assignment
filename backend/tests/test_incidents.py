import os
from datetime import datetime
import httpx
import pytest

BASE=os.getenv("TEST_API_URL","http://localhost:8000")

@pytest.mark.asyncio
async def test_driver_incident_is_structured_and_updates_eta():
    async with httpx.AsyncClient(base_url=BASE,timeout=20) as client:
        await client.post("/seed")
        assigned=await client.post("/orders/O001/assign",json={"driver_id":"D001"})
        assert assigned.status_code==200
        before=(await client.get("/orders")).json()
        old_eta=datetime.fromisoformat(next(o["eta"] for o in before if o["id"]=="O001"))
        incident=await client.post("/incidents",json={"driver_id":"D001","text":"Heavy traffic, 15 minute delay"})
        assert incident.status_code==200
        body=incident.json()
        assert body["type"]=="traffic"
        assert body["delay_minutes"]==15
        assert body["location"]["lat"] is not None and body["location"]["lon"] is not None
        after=(await client.get("/orders")).json()
        new_eta=datetime.fromisoformat(next(o["eta"] for o in after if o["id"]=="O001"))
        assert (new_eta-old_eta).total_seconds()>=14*60
        rows=(await client.get("/incidents")).json()
        assert any(row["id"]==body["id"] for row in rows)
