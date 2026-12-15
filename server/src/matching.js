// Smart matching: scores every suitable truck out of 100 and explains why.
// It is a transparent scoring model. Once you have real trip history you can
// replace score() with a trained model and keep everything else the same.
import { straightKm } from './roads.js';

export function score(truck, pickup, tonnes) {
  const km = Math.round(straightKm([truck.lat, truck.lng], pickup) * 1.25);
  const near = 45 * Math.exp(-km / 120);              // closer is better
  const fit = 25 * Math.min(1, tonnes / truck.capacity_t); // less wasted space is better
  const rating = 20 * ((truck.rating ?? 4) / 5);      // new drivers start at 4 stars
  const history = 10 * Math.min(1, truck.trips / 20);
  const reasons = [
    km < 8 ? 'Already in the pickup area' : `About ${km} km from pickup`,
    truck.rating ? `Rated ${truck.rating.toFixed(1)} over ${truck.trips} ${truck.trips === 1 ? 'trip' : 'trips'}` : 'New on PEZATRUCK',
  ];
  if (tonnes / truck.capacity_t >= 0.6) reasons.push('Good fit for your load');
  return { score: Math.round(near + fit + rating + history), km, reasons };
}

/** Trucks that are approved, free and big enough, best match first. `q` runs a query. */
export async function findTrucks(q, { pickup, tonnes, type = null, bookingId = null }) {
  const trucks = await q(
    `SELECT t.id, t.type, t.make, t.plate, t.capacity_t, t.town, t.lat, t.lng, u.name AS driver,
       (SELECT avg(b.rating)::float FROM bookings b WHERE b.truck_id = t.id) AS rating,
       (SELECT count(*)::int FROM bookings b WHERE b.truck_id = t.id AND b.status = 'completed') AS trips
     FROM trucks t JOIN users u ON u.id = t.owner_id
     WHERE t.status = 'approved' AND t.available AND u.active
       AND t.capacity_t >= $1 AND ($2::text IS NULL OR t.type = $2)
       AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.truck_id = t.id AND b.status IN ('requested','accepted','in_transit'))
       AND NOT EXISTS (SELECT 1 FROM booking_declines d WHERE d.truck_id = t.id AND d.booking_id = $3)`,
    [tonnes, type, bookingId],
  );
  return trucks
    .map(({ lat, lng, plate, ...t }) => ({ ...t, ...score({ ...t, lat, lng }, pickup, tonnes) }))
    .sort((a, b) => b.score - a.score);
}
