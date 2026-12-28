import asyncio, json, os, statistics, time
import httpx, websockets
API=os.getenv("API_URL","http://localhost:8000")
WS=API.replace("http://","ws://").replace("https://","wss://")+"/ws"
async def main():
    samples=[]; seen=asyncio.Queue()
    async with websockets.connect(WS) as ws:
        async def receiver():
            while True:
                event=json.loads(await ws.recv())
                if event.get("type")=="driver.location": await seen.put(event)
        task=asyncio.create_task(receiver())
        async with httpx.AsyncClient(base_url=API,timeout=10) as client:
            drivers=(await client.get("/drivers")).json()
            if not drivers: raise SystemExit("No drivers; seed the API first")
            did=drivers[0]["id"]
            for i in range(100):
                sent=time.perf_counter()
                await client.post(f"/drivers/{did}/location",json={"lat":18.52+i*0.000001,"lon":73.8567,"speed_kph":25})
                await seen.get()
                samples.append((time.perf_counter()-sent)*1000)
        task.cancel()
    ordered=sorted(samples)
    percentile=lambda p:round(ordered[min(len(ordered)-1,int((len(ordered)-1)*p))],2)
    print(json.dumps({"samples":len(samples),"p50_ms":percentile(.50),"p95_ms":percentile(.95),"max_ms":round(max(samples),2)},indent=2))
if __name__=="__main__": asyncio.run(main())
