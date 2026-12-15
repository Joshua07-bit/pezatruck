import { useEffect, useRef } from 'react';
import L from 'leaflet';

const pin = (cls, label) => L.divIcon({ className: '', html: `<span class="pin ${cls}">${label}</span>`, iconSize: [0, 0] });
const truckIcon = L.divIcon({
  className: '',
  html: '<span class="truck-pin"><svg viewBox="0 0 40 26" width="34" height="22"><path d="M1 3h22v16H1zM25 8h7l6 6v5H25z" fill="#011a46"/><circle cx="9" cy="20" r="4" fill="#011a46" stroke="#fd7802" stroke-width="1.5"/><circle cx="31" cy="20" r="4" fill="#011a46" stroke="#fd7802" stroke-width="1.5"/></svg></span>',
  iconSize: [46, 34], iconAnchor: [23, 17],
});

/**
 * points: the route as [[lat, lng], ...]. truck: live [lat, lng] or null.
 * onMove(which, [lat, lng]): lets the person drag the pickup and delivery pins.
 */
export default function RouteMap({ points, truck, onMove, label = 'Map of the route' }) {
  const box = useRef(null);
  const map = useRef(null);
  const layers = useRef({});
  const move = useRef(onMove);
  move.current = onMove;

  useEffect(() => {
    const m = L.map(box.current, { scrollWheelZoom: false, zoomSnap: 0.25 }).setView([-14, 28], 6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    map.current = m;
    const watch = new ResizeObserver(() => m.invalidateSize());
    watch.observe(box.current);
    return () => { watch.disconnect(); m.remove(); map.current = null; layers.current = {}; };
  }, []);

  const key = JSON.stringify(points);
  useEffect(() => {
    const m = map.current;
    const route = JSON.parse(key);
    const draggable = Boolean(move.current);
    const group = L.featureGroup([
      L.polyline(route, { color: '#fff', weight: 9 }),
      L.polyline(route, { color: '#014399', weight: 5 }),
    ]).addTo(m);
    for (const [which, at, text] of [['pickup', route[0], 'Pickup'], ['dropoff', route.at(-1), 'Delivery']]) {
      L.marker(at, { icon: pin(which, text), draggable, keyboard: draggable, alt: text })
        .on('dragend', (e) => { const p = e.target.getLatLng(); move.current?.(which, [p.lat, p.lng]); })
        .addTo(group);
    }
    m.fitBounds(L.latLngBounds(route), { padding: [48, 48], maxZoom: 13, animate: false });
    return () => { group.remove(); };
  }, [key]);

  const lat = truck?.[0];
  const lng = truck?.[1];
  useEffect(() => {
    if (lat == null) { layers.current.truck?.remove(); layers.current.truck = null; return; }
    if (layers.current.truck) layers.current.truck.setLatLng([lat, lng]);
    else layers.current.truck = L.marker([lat, lng], { icon: truckIcon, zIndexOffset: 1000, alt: 'Truck position' }).addTo(map.current);
  }, [lat, lng]);

  return <div ref={box} className="map" role="region" aria-label={label} />;
}
