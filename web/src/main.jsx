import React, { useEffect, useMemo, useRef, useState } from "react";
import DriverApp from "./DriverApp.jsx";
import { createRoot } from "react-dom/client";
import * as maplibregl from "maplibre-gl";
import {
  Activity,
  Truck,
  Package,
  Radio,
  Brain,
  Plus,
  Navigation,
  Clock,
  AlertTriangle,
  Send,
  CheckCircle2,
  MapPin,
} from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
const API = import.meta.env.VITE_API_URL || "http://localhost:8000";
function App() {
  const mapEl = useRef(null),
    map = useRef(null),
    markers = useRef({});
  const [drivers, setDrivers] = useState([]),
    [orders, setOrders] = useState([]),
    [incidents, setIncidents] = useState([]),
    [selected, setSelected] = useState(null),
    [tab, setTab] = useState("dispatch"),
    [question, setQuestion] = useState(
      "Which orders are at risk of missing their deadline?",
    ),
    [answer, setAnswer] = useState(null),
    [note, setNote] = useState(""),
    [toast, setToast] = useState(""),
    [newOrder, setNewOrder] = useState(false),
    [driverPage, setDriverPage] = useState(1),
    [customerPage, setCustomerPage] = useState(1);
  const DRIVER_PAGE_SIZE = 10,
    CUSTOMER_PAGE_SIZE = 8;
  const active = orders.filter((o) => o.status !== "delivered");
  const driverPageCount = Math.max(
    1,
    Math.ceil(drivers.length / DRIVER_PAGE_SIZE),
  );
  const customerPageCount = Math.max(
    1,
    Math.ceil(active.length / CUSTOMER_PAGE_SIZE),
  );
  const pagedDrivers = drivers.slice(
    (driverPage - 1) * DRIVER_PAGE_SIZE,
    driverPage * DRIVER_PAGE_SIZE,
  );
  const pagedCustomers = active.slice(
    (customerPage - 1) * CUSTOMER_PAGE_SIZE,
    customerPage * CUSTOMER_PAGE_SIZE,
  );
  const refresh = async () => {
    try {
      const [d, o, i] = await Promise.all([
        fetch(API + "/drivers").then((r) => r.json()),
        fetch(API + "/orders").then((r) => r.json()),
        fetch(API + "/incidents").then((r) => r.json()),
      ]);
      setDrivers(d);
      setOrders(o);
      setIncidents(i);
    } catch {
      setToast("API unavailable — start with docker compose up --build");
    }
  };
  useEffect(() => {
    setDriverPage((page) => Math.min(page, driverPageCount));
    setCustomerPage((page) => Math.min(page, customerPageCount));
  }, [driverPageCount, customerPageCount]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    let lastEventId = Number(localStorage.getItem("fleet-last-event") || 0);
    const seen = new Set();
    const ws = new WebSocket(
      API.replace("http", "ws") + "/ws?last_event_id=" + lastEventId,
    );
    ws.onmessage = (e) => {
      const event = JSON.parse(e.data);
      if (event.event_id) {
        if (seen.has(event.event_id)) return;
        seen.add(event.event_id);
        lastEventId = Math.max(lastEventId, event.event_id);
        localStorage.setItem("fleet-last-event", String(lastEventId));
      }
      refresh();
    };
    return () => {
      clearInterval(t);
      ws.close();
    };
  }, []);
  useEffect(() => {
    if (!map.current && mapEl.current) {
      map.current = new maplibregl.Map({
        container: mapEl.current,
        style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
        center: [73.8567, 18.5204],
        zoom: 12,
      });
      map.current.addControl(new maplibregl.NavigationControl(), "top-right");
      map.current.on("load", () => {
        refresh();
        map.current.addSource("delivery-zones", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                properties: { name: "North" },
                geometry: {
                  type: "Polygon",
                  coordinates: [
                    [
                      [73.82, 18.535],
                      [73.89, 18.535],
                      [73.89, 18.575],
                      [73.82, 18.575],
                      [73.82, 18.535],
                    ],
                  ],
                },
              },
              {
                type: "Feature",
                properties: { name: "South" },
                geometry: {
                  type: "Polygon",
                  coordinates: [
                    [
                      [73.82, 18.465],
                      [73.89, 18.465],
                      [73.89, 18.505],
                      [73.82, 18.505],
                      [73.82, 18.465],
                    ],
                  ],
                },
              },
              {
                type: "Feature",
                properties: { name: "East" },
                geometry: {
                  type: "Polygon",
                  coordinates: [
                    [
                      [73.875, 18.495],
                      [73.925, 18.495],
                      [73.925, 18.545],
                      [73.875, 18.545],
                      [73.875, 18.495],
                    ],
                  ],
                },
              },
              {
                type: "Feature",
                properties: { name: "West" },
                geometry: {
                  type: "Polygon",
                  coordinates: [
                    [
                      [73.785, 18.495],
                      [73.835, 18.495],
                      [73.835, 18.545],
                      [73.785, 18.545],
                      [73.785, 18.495],
                    ],
                  ],
                },
              },
              {
                type: "Feature",
                properties: { name: "Central" },
                geometry: {
                  type: "Polygon",
                  coordinates: [
                    [
                      [73.835, 18.505],
                      [73.875, 18.505],
                      [73.875, 18.54],
                      [73.835, 18.54],
                      [73.835, 18.505],
                    ],
                  ],
                },
              },
            ],
          },
        });
        map.current.addLayer({
          id: "zone-fill",
          type: "fill",
          source: "delivery-zones",
          paint: { "fill-color": "#78a77b", "fill-opacity": 0.08 },
        });
        map.current.addLayer({
          id: "zone-outline",
          type: "line",
          source: "delivery-zones",
          paint: {
            "line-color": "#659276",
            "line-width": 1.5,
            "line-dasharray": [3, 2],
          },
        });
      });
    }
  }, []);
  useEffect(() => {
    if (!map.current) return;
    drivers.forEach((d) => {
      if (!markers.current[d.id]) {
        const el = document.createElement("div");
        el.className = "driver-marker";
        el.innerHTML = "↗";
        el.onclick = () => setSelected(d.id);
        markers.current[d.id] = new maplibregl.Marker({ element: el })
          .setLngLat([d.lon, d.lat])
          .addTo(map.current);
      } else markers.current[d.id].setLngLat([d.lon, d.lat]);
    });
    orders.forEach((o) => {
      const key = "order-" + o.id;
      if (!markers.current[key]) {
        const el = document.createElement("div");
        el.className = "order-marker";
        el.textContent = "";
        markers.current[key] = new maplibregl.Marker({ element: el })
          .setLngLat([o.lon, o.lat])
          .addTo(map.current);
      }
    });
  }, [drivers, orders]);
  useEffect(() => {
    if (!selected || !map.current || !map.current.isStyleLoaded()) return;
    let alive = true;
    fetch(API + "/drivers/" + selected + "/history")
      .then((r) => r.json())
      .then((points) => {
        if (!alive || !map.current) return;
        const coords = points.map((p) => [p.lon, p.lat]);
        const driver = drivers.find((d) => d.id === selected);
        const fallback = [driver?.lon || 73.8567, driver?.lat || 18.5204];
        const feature = {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: coords.length > 1 ? coords : [fallback, fallback],
          },
          properties: {},
        };
        if (map.current.getSource("driver-history"))
          map.current.getSource("driver-history").setData(feature);
        else {
          map.current.addSource("driver-history", {
            type: "geojson",
            data: feature,
          });
          map.current.addLayer({
            id: "driver-history-line",
            type: "line",
            source: "driver-history",
            paint: {
              "line-color": "#4b9667",
              "line-width": 4,
              "line-opacity": 0.85,
            },
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selected, drivers]);
  const selectedDriver = drivers.find((d) => d.id === selected);
  async function assign(o, d) {
    const r = await fetch(API + "/orders/" + o.id + "/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ driver_id: d }),
    });
    if (!r.ok) {
      setToast("Assignment conflict: driver/order already claimed");
      return;
    }
    setToast("Order " + o.id + " assigned");
    refresh();
  }
  async function copilot() {
    const r = await fetch(API + "/copilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    setAnswer(await r.json());
  }
  async function recommend(o) {
    const r = await fetch(API + "/orders/" + o.id + "/recommendations");
    const data = await r.json();
    setAnswer({
      answer: "Top driver recommendations with ETA and distance rationale.",
      data,
    });
    setTab("copilot");
  }
  async function sendNote() {
    if (!note.trim()) return;
    await fetch(API + "/incidents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ driver_id: selected, text: note }),
    });
    setNote("");
    setToast("Incident recorded; affected ETAs recalculated");
    refresh();
  }
  async function addOrder(e) {
    e.preventDefault();
    await fetch(API + "/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: "New customer",
        zone: "Central",
        lat: 18.525 + Math.random() * 0.02,
        lon: 73.84 + Math.random() * 0.03,
        deadline: new Date(Date.now() + 45 * 60000).toISOString(),
      }),
    });
    setNewOrder(false);
    refresh();
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Navigation size={20} />
          </div>
          <div>
            <b>
              fleet<span>ops</span>
            </b>
            <small>DISPATCH CONTROL</small>
          </div>
        </div>
        <div className="workspace">
          <span className="live-dot" /> LIVE OPERATIONS{" "}
          <span className="live-pill">LIVE</span>
        </div>
        <nav>
          <button
            className={tab === "dispatch" ? "active" : ""}
            onClick={() => setTab("dispatch")}
          >
            <Activity /> Dispatch overview
          </button>
          <button
            className={tab === "copilot" ? "active" : ""}
            onClick={() => setTab("copilot")}
          >
            <Brain /> AI copilot
          </button>
          <button
            onClick={() =>
              setToast("Driver mobile view: open /?driver=D001 in another tab")
            }
          >
            <Truck /> Driver app <span className="nav-tag">MOBILE</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="user">
            <div className="avatar">YD</div>
            <div>
              <b>Dispatcher</b>
              <small>Operations team</small>
            </div>
            <span>•••</span>
          </div>
        </div>
      </aside>
      <main className="main">
        <header>
          <div>
            <div className="eyebrow">MONDAY, PUNE · CONTROL ROOM</div>
            <h1>
              {tab === "dispatch" ? "Dispatch overview" : "Operations copilot"}
            </h1>
            <p>Monitor your fleet and keep every delivery moving.</p>
          </div>
          <div className="header-actions">
            <span className="connection">
              <i /> System operational
            </span>
            <button className="primary" onClick={() => setNewOrder(true)}>
              <Plus size={16} /> Create order
            </button>
          </div>
        </header>
        <section className="metrics">
          <Metric
            icon={<Truck />}
            label="Total drivers"
            value={drivers.length}
            foot="Across 5 delivery zones"
          />
          <Metric
            icon={<Package />}
            label="Active orders"
            value={active.length}
            foot={
              orders.filter((o) => o.status === "created").length +
              " awaiting assignment"
            }
          />
          <Metric
            icon={<CheckCircle2 />}
            label="Delivered"
            value={orders.filter((o) => o.status === "delivered").length}
            foot="Completed this shift"
          />
          <Metric
            icon={<Radio />}
            label="Live GPS"
            value={
              drivers.filter(
                (d) => Date.now() - new Date(d.updated_at).getTime() < 15000,
              ).length
            }
            foot="Updates every second"
          />{" "}
        </section>
        {tab === "dispatch" ? (
          <div className="content-grid">
            <section className="map-panel">
              <div className="panel-head">
                <div>
                  <h2>Live fleet map</h2>
                  <p>Driver locations and active delivery points</p>
                </div>
                <span className="map-live">
                  <i /> LIVE TRACKING
                </span>
              </div>
              <div className="map-wrap">
                <div ref={mapEl} className="map" />
              </div>
              <div className="map-legend">
                <span>
                  <i className="legend-driver" /> Available driver
                </span>
                <span>
                  <i className="legend-order" /> Delivery order
                </span>
                <span>
                  <i className="legend-busy" /> Assigned
                </span>
                <small>OpenStreetMap · MapLibre</small>
              </div>
            </section>
            <section className="orders-panel">
              <div className="panel-head">
                <div>
                  <h2>Order queue</h2>
                  <p>{active.length} orders need attention</p>
                </div>
                <button className="icon-btn" onClick={refresh}>
                  ↻
                </button>
              </div>
              <div className="order-list">
                {pagedCustomers.map((o) => (
                  <article className="order" key={o.id}>
                    <div className="order-top">
                      <b>{o.id}</b>
                      <span className={"status " + o.status}>
                        {o.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="order-customer">{o.customer}</div>
                    <div className="order-meta">
                      <span>
                        <MapPin size={12} />
                        {o.zone} zone
                      </span>
                      <span>
                        <Clock size={12} />
                        {new Date(o.deadline).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <div className="order-actions">
                      {o.status === "created" ? (
                        <>
                          <button onClick={() => recommend(o)}>
                            AI suggest
                          </button>
                          <select
                            aria-label={"Assign driver to " + o.id}
                            defaultValue=""
                            onChange={(e) =>
                              e.target.value && assign(o, e.target.value)
                            }
                          >
                            <option value="" disabled>
                              Assign driver…
                            </option>
                            {drivers
                              .filter((d) => d.status === "available")
                              .map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name} · {d.zone}
                                </option>
                              ))}
                          </select>
                        </>
                      ) : (
                        <span className="assigned-to">
                          Driver {o.driver_id}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              <Pagination
                page={customerPage}
                pageCount={customerPageCount}
                onPageChange={setCustomerPage}
                label="customers"
              />
            </section>
            <section className="drivers-panel">
              <div className="panel-head">
                <div>
                  <h2>Fleet roster</h2>
                  <p>Click a driver to inspect activity</p>
                </div>
                <span className="count">{drivers.length} online</span>
              </div>
              <div className="driver-list">
                {pagedDrivers.map((d) => (
                  <button
                    className={
                      "driver-row " + (selected === d.id ? "chosen" : "")
                    }
                    key={d.id}
                    onClick={() => setSelected(d.id)}
                  >
                    <div className="driver-avatar">
                      <Truck size={15} />
                    </div>
                    <div className="driver-info">
                      <b>{d.name}</b>
                      <small>
                        {d.zone} zone · {d.speed_kph || 0} km/h
                      </small>
                    </div>
                    <span className={"status " + d.status}>{d.status}</span>
                  </button>
                ))}
              </div>
              <Pagination
                page={driverPage}
                pageCount={driverPageCount}
                onPageChange={setDriverPage}
                label="drivers"
              />
            </section>
            <section className="detail-panel">
              <div className="panel-head">
                <div>
                  <h2>
                    {selectedDriver ? selectedDriver.name : "Driver activity"}
                  </h2>
                  <p>
                    {selectedDriver
                      ? "Last known location and incident reporting"
                      : "Select a driver from the roster"}
                  </p>
                </div>
              </div>
              {selectedDriver ? (
                <>
                  <div className="detail-stats">
                    <div>
                      <small>ZONE</small>
                      <b>{selectedDriver.zone}</b>
                    </div>
                    <div>
                      <small>STATUS</small>
                      <b>{selectedDriver.status}</b>
                    </div>
                    <div>
                      <small>COORDINATES</small>
                      <b>
                        {selectedDriver.lat.toFixed(4)},{" "}
                        {selectedDriver.lon.toFixed(4)}
                      </b>
                    </div>
                  </div>
                  <div className="incident-input">
                    <label htmlFor="incident">
                      Driver voice note / incident
                    </label>
                    <textarea
                      id="incident"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. Heavy traffic, 15 minute delay…"
                    />
                    <button className="primary" onClick={sendNote}>
                      <Send size={14} /> Submit incident
                    </button>
                  </div>
                </>
              ) : (
                <div className="empty">
                  Choose a driver to see the latest GPS and submit an incident.
                </div>
              )}
              <div className="incident-feed">
                <div className="incident-feed-title">Recent incidents</div>
                {incidents
                  .filter((i) => !selected || i.driver_id === selected)
                  .slice(0, 4)
                  .map((i) => (
                    <div className="incident-item" key={i.id}>
                      <b>{i.type.replace("_", " ")}</b>
                      <span>+{i.delay_minutes} min</span>
                      <p>{i.description}</p>
                      <small>
                        {i.lat?.toFixed(4)}, {i.lon?.toFixed(4)}
                      </small>
                    </div>
                  ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="copilot-page">
            <div className="copilot-intro">
              <div className="ai-orb">
                <Brain size={28} />
              </div>
              <div>
                <h2>Operations intelligence</h2>
                <p>
                  Ask questions about your live fleet. Answers are grounded in
                  the operational database.
                </p>
              </div>
            </div>
            <div className="question-box">
              <label htmlFor="question">Ask the fleet copilot</label>
              <textarea
                id="question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <button className="primary" onClick={copilot}>
                <Send size={15} /> Ask copilot
              </button>
            </div>
            {answer && (
              <div className="answer">
                <h3>Live data response</h3>
                <p>{answer.answer}</p>
                <pre>{JSON.stringify(answer.data, null, 2)}</pre>
              </div>
            )}
            <div className="suggestions">
              <b>Try asking</b>
              <button
                onClick={() =>
                  setQuestion("Which drivers in North zone are available?")
                }
              >
                Available drivers by zone
              </button>
              <button
                onClick={() =>
                  setQuestion("Which orders will miss their deadline?")
                }
              >
                Orders at risk of delay
              </button>
              <button
                onClick={() => setQuestion("Show current order status counts")}
              >
                Order lifecycle summary
              </button>
            </div>
          </section>
        )}
      </main>
      {newOrder && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={addOrder}>
            <h2>Create delivery order</h2>
            <p>
              Creates a seeded Pune-area delivery with a 45-minute deadline.
            </p>
            <label>Delivery location</label>
            <div className="fake-input">Pune · Central zone</div>
            <label>Deadline</label>
            <div className="fake-input">45 minutes from now</div>
            <div className="modal-actions">
              <button type="button" onClick={() => setNewOrder(false)}>
                Cancel
              </button>
              <button className="primary">Create order</button>
            </div>
          </form>
        </div>
      )}
      {toast && (
        <button className="toast" onClick={() => setToast("")}>
          {toast} ×
        </button>
      )}
    </div>
  );
}
function Pagination({ page, pageCount, onPageChange, label }) {
  return (
    <div className="pagination" aria-label={label + " pagination"}>
      <button
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        aria-label={"Previous " + label}
      >
        Previous
      </button>
      <span>
        Page {page} of {pageCount}
      </span>
      <button
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
        aria-label={"Next " + label}
      >
        Next
      </button>
    </div>
  );
}
function Metric({ icon, label, value, foot }) {
  return (
    <div className="metric">
      <div className="metric-icon">{icon}</div>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <p>{foot}</p>
      </div>
    </div>
  );
}
const driverId = new URLSearchParams(location.search).get("driver");
createRoot(document.getElementById("root")).render(
  driverId ? <DriverApp driverId={driverId} /> : <App />,
);
