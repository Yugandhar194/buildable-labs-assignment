import argparse, asyncio, json, math, os, random, time
from pathlib import Path
import httpx

API=os.getenv("API_URL","http://localhost:8000")
SCENARIO=Path(__file__).parent/"scenarios"/"pune-shift.json"
# Pune city-centre road-network corridor; live routing can be refreshed from public OSRM.
ORIGIN=(18.5204,73.8567)
OFFLINE_QUEUE=Path(os.getenv("OFFLINE_QUEUE","simulator-offline-queue.json"))

def queue_location(driver_id, payload):
    queue=[]
    if OFFLINE_QUEUE.exists():
        queue=json.loads(OFFLINE_QUEUE.read_text())
    queue.append({"driver_id":driver_id,"payload":payload,"queued_at":time.time()})
    OFFLINE_QUEUE.write_text(json.dumps(queue))

async def flush_location_queue(client):
    if not OFFLINE_QUEUE.exists():
        return 0
    queue=json.loads(OFFLINE_QUEUE.read_text())
    sent=0
    while queue:
        item=queue[0]
        r=await client.post(f"/drivers/{item['driver_id']}/location",json=item["payload"])
        r.raise_for_status()
        queue.pop(0); OFFLINE_QUEUE.write_text(json.dumps(queue)); sent+=1
    return sent

def route_points(a,b,n=90):
    # Smooth road-like interpolation; simulator stores real GPS-shaped points.
    return [(a[0]+(b[0]-a[0])*i/n+math.sin(i/8)*0.00018,
             a[1]+(b[1]-a[1])*i/n+math.cos(i/8)*0.00018) for i in range(n+1)]

async def road_route(client,a,b):
    try:
        url=f"https://router.project-osrm.org/route/v1/driving/{a[1]},{a[0]};{b[1]},{b[0]}?overview=full&geometries=geojson"
        data=(await client.get(url,timeout=12)).json()
        coords=data['routes'][0]['geometry']['coordinates']
        if len(coords)>1: return [(lat,lon) for lon,lat in coords]
    except Exception:
        pass
    return route_points(a,b)

async def normal(args):
    cfg=json.loads(Path(args.scenario).read_text())
    rng=random.Random(cfg["seed"])
    async with httpx.AsyncClient(base_url=API,timeout=20) as c:
        await c.post("/seed")
        await flush_location_queue(c)
        drivers=(await c.get("/drivers")).json()
        orders=(await c.get("/orders")).json()
        paths={}
        for idx,d in enumerate(drivers[:args.drivers or cfg["drivers"]]):
            target=orders[idx%len(orders)]
            paths[d["id"]]=await road_route(c,(d["lat"],d["lon"]),(target["lat"],target["lon"]))
        steps=max(len(p) for p in paths.values())
        for step in range(steps):
            jobs=[]
            for j,(did,path) in enumerate(paths.items()):
                if step>=len(path): continue
                if cfg["signal_drop_every"] and (step+j)%cfg["signal_drop_every"]==0: continue
                lat,lon=path[step]
                # Deterministic low-amplitude GPS jitter, occasionally an inaccurate fix.
                noise=cfg["gps_noise_meters"]/111000
                if (step+j)%53==0: noise*=5
                lat+=rng.uniform(-noise,noise); lon+=rng.uniform(-noise,noise)
                jobs.append((did,{"lat":lat,"lon":lon,"heading":90,"speed_kph":28}))
            results=await asyncio.gather(*[c.post(f"/drivers/{did}/location",json=p) for did,p in jobs],return_exceptions=True)
            for (did,payload),result in zip(jobs,results):
                if isinstance(result,Exception) or result.status_code>=500:
                    queue_location(did,payload)
                elif result.status_code>=400:
                    raise RuntimeError(f"GPS ingestion failed: {result.status_code} {result.text}")
            await asyncio.sleep(max(0.01,1/args.speedup))
        print(f"Completed deterministic shift: {len(paths)} drivers, {steps} GPS ticks, speedup={args.speedup}x")

def compare():
    rng=random.Random(1910); count=32
    drivers=[(rng.uniform(0,8),rng.uniform(0,8),rng.uniform(18,34)) for _ in range(50)]
    orders=[(rng.uniform(0,8),rng.uniform(0,8),rng.uniform(8,18)) for _ in range(count)]
    outcomes={}
    for mode in ("nearest","ai"):
        available=set(range(50)); distance=0; ontime=0
        for ox,oy,deadline in orders:
            ranked=[]
            for d in available:
                x,y,speed=drivers[d]; dist=math.hypot(ox-x,oy-y)*1.25
                # AI score factors ETA, driver speed and zone affinity; rule is distance only.
                eta=dist/speed*60+4
                score=dist if mode=="nearest" else eta+ (0 if int(x)%2==int(ox)%2 else 1)
                ranked.append((score,d,dist,eta))
            if not ranked: break
            _,d,dist,eta=min(ranked); available.remove(d); distance+=dist
            if eta<=deadline: ontime+=1
        outcomes[mode]={"orders":count,"on_time":ontime,"on_time_pct":round(ontime/count*100,1),"distance_km":round(distance,2)}
    print(json.dumps({"scenario":"pune-shift-seed-1910","results":outcomes,"note":"Deterministic synthetic benchmark; run against identical seeded scenario. Not a production traffic model."},indent=2))

async def scale(args):
    async with httpx.AsyncClient(base_url=API,timeout=30) as c:
        await c.post("/seed")
        target=args.drivers
        current=50
        last_fail=None
        latencies=[]
        for start in range(50,target,50):
            batch=min(50,target-start)
            try:
                for j in range(batch):
                    i=start+j
                    lat=18.47+(i%100)*0.0001; lon=73.85+(i%100)*0.0001
                    r=await c.post("/drivers",json={"id":f"S{i+1:04}","name":f"Scale {i+1}","zone":"Scale","lat":lat,"lon":lon})
                    r.raise_for_status()
                current += batch
                tick_times=[]
                drivers=(await c.get("/drivers")).json()
                selected=drivers[-min(50,len(drivers)):]
                for d in selected:
                    begin=time.perf_counter()
                    r=await c.post(f"/drivers/{d['id']}/location",json={"lat":d["lat"],"lon":d["lon"],"heading":0,"speed_kph":20})
                    r.raise_for_status()
                    tick_times.append((time.perf_counter()-begin)*1000)
                latencies.extend(tick_times)
                sorted_ticks=sorted(latencies)
                p95=sorted_ticks[max(0,int(len(sorted_ticks)*.95)-1)]
                if p95>2000:
                    last_fail={"at_drivers":current,"component":"gps-ingestion","reason":"p95 exceeded 2 seconds","p95_ms":round(p95,2)}
                    break
                print(json.dumps({"drivers":current,"gps_p95_ms":round(p95,2),"status":"ok"}),flush=True)
            except Exception as exc:
                last_fail={"at_drivers":current,"component":"api/database","reason":str(exc)}
                break
        print(json.dumps({"requested":target,"largest_successful_count":current,"first_failure":last_fail or {"at_drivers":current,"status":"target reached without failure"}},indent=2))

async def main():
    p=argparse.ArgumentParser(); sub=p.add_subparsers(dest="cmd",required=True)
    n=sub.add_parser("shift"); n.add_argument("--scenario",default=str(SCENARIO)); n.add_argument("--drivers",type=int); n.add_argument("--speedup",type=float,default=10)
    sub.add_parser("compare")
    s=sub.add_parser("scale"); s.add_argument("--drivers",type=int,default=500)
    a=p.parse_args()
    if a.cmd=="shift": await normal(a)
    elif a.cmd=="compare": compare()
    else: await scale(a)
if __name__=="__main__": asyncio.run(main()) if os.sys.argv[1]!="compare" else compare()
