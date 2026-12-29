import React,{useEffect,useState}from'react';import{Truck,MapPin,Clock,Mic,CheckCircle2,AlertCircle,Send}from'lucide-react';
const API=import.meta.env.VITE_API_URL||'http://localhost:8000';
export default function DriverApp({driverId}){
 const[orders,setOrders]=useState([]),[note,setNote]=useState(''),[toast,setToast]=useState(''),[tick,setTick]=useState(Date.now());
 const refresh=()=>fetch(API+'/orders').then(r=>r.json()).then(setOrders).catch(()=>setToast('Cannot reach dispatch API'));
 async function queuedRequest(path,body){
   const key='fleet-offline-actions';
   try {
     const r=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
     return r;
   } catch {
     const queue=JSON.parse(localStorage.getItem(key)||'[]');
     queue.push({path,body,queued_at:new Date().toISOString()});
     localStorage.setItem(key,JSON.stringify(queue));
     setToast('Offline — update queued and will sync in order');
     throw new Error('queued');
   }
 }
 async function flushQueue(){
   const key='fleet-offline-actions';
   const queue=JSON.parse(localStorage.getItem(key)||'[]');
   for(let i=0;i<queue.length;i++){
     const item=queue[i];
     const r=await fetch(API+item.path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(item.body)});
     if(!r.ok) throw new Error('Queued update failed');
     queue.shift();i--;localStorage.setItem(key,JSON.stringify(queue));
   }
 }
 useEffect(()=>{refresh();const t=setInterval(()=>{refresh();setTick(Date.now())},1000);const online=()=>flushQueue().then(refresh).catch(()=>setToast('Queued sync failed — will retry'));window.addEventListener('online',online);return()=>{clearInterval(t);window.removeEventListener('online',online)}},[]);
 const assigned=orders.filter(o=>o.driver_id===driverId&&['assigned','picked_up'].includes(o.status)),pending=assigned.filter(o=>!o.accepted_at);
 async function respond(order,action){try{const r=await queuedRequest('/orders/'+order.id+'/respond',{driver_id:driverId,action});const data=await r.json();setToast(r.ok?'Assignment '+action+'ed':(data.detail||'Request failed'));refresh()}catch(e){if(e.message!=='queued')setToast('Request failed')}}
 async function update(order,status){try{const r=await queuedRequest('/orders/'+order.id+'/status',{status});setToast(r.ok?'Order marked '+status:'Could not update order');refresh()}catch(e){if(e.message!=='queued')setToast('Could not update order')}}
 async function submitNote(){if(!note.trim())return;await fetch(API+'/incidents',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({driver_id:driverId,text:note})});setNote('');setToast('Voice note sent to dispatch')}
 function speak(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){setToast('Speech recognition unavailable — type your note instead');return}const rec=new SR();rec.lang='en-IN';rec.onresult=e=>setNote(v=>v+' '+e.results[0][0].transcript);rec.onerror=()=>setToast('Speech input failed — use typed fallback');rec.start()}
 return <div className="driver-shell"><header className="driver-header"><div className="brand-icon"><Truck/></div><div><b>FleetOps Driver</b><small>DRIVER MOBILE CONSOLE</small></div><span className="driver-online">● CONNECTED</span></header><main className="driver-content"><div className="driver-welcome"><span>GOOD SHIFT</span><h1>{driverId}</h1><p>Assignments and delivery updates</p></div>
 {pending.map(o=>{const remaining=Math.max(0,30-Math.floor((tick-new Date(o.assigned_at||tick).getTime())/1000));return <section className="driver-card pending-card" key={o.id}><div className="driver-card-title"><AlertCircle/><b>New assignment · {o.id}</b></div><p>{o.customer} · {o.zone} zone</p><div className="timer"><Clock size={15}/> Respond within <strong>{remaining}s</strong></div><div className="driver-buttons"><button onClick={()=>respond(o,'reject')} className="reject">Reject</button><button onClick={()=>respond(o,'accept')} className="accept" disabled={remaining===0}>Accept assignment</button></div></section>})}
 {assigned.filter(o=>o.accepted_at).map(o=><section className="driver-card" key={o.id}><div className="driver-card-title"><CheckCircle2/><b>{o.id} · {o.status.replace('_',' ')}</b></div><p>{o.customer} · {o.zone} zone</p><div className="driver-meta"><span><MapPin size={14}/> {o.lat.toFixed(4)}, {o.lon.toFixed(4)}</span><span><Clock size={14}/> Deadline {new Date(o.deadline).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</span></div><div className="driver-buttons">{o.status==='assigned'?<button className="accept full" onClick={()=>update(o,'picked_up')}>Mark picked up</button>:<button className="accept full" onClick={()=>update(o,'delivered')}>Complete delivery</button>}</div></section>)}
 {!assigned.length&&<section className="driver-card empty-driver"><Truck size={30}/><b>No active assignments</b><p>Stay online. New dispatch offers will appear here.</p></section>}
 <section className="driver-card"><div className="driver-card-title"><Mic/><b>Send voice note to dispatch</b></div><textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Report traffic, breakdowns or delivery issues…"/><div className="driver-buttons"><button className="reject" onClick={speak}><Mic size={15}/> Speak</button><button className="accept" onClick={submitNote}><Send size={15}/> Send note</button></div><small className="fallback-note">Speech-to-text depends on browser support. Typed notes always work.</small></section>
 </main>{toast&&<button className="toast" onClick={()=>setToast('')}>{toast} ×</button>}</div>
}
