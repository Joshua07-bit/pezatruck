// Booking helpers shared by the customer, driver and admin routes.
import { one, query } from './db.js';
import { HttpError } from './http.js';
import { findTrucks } from './matching.js';

export const addEvent = (q, bookingId, message) =>
  q('INSERT INTO booking_events (booking_id, message) VALUES ($1,$2)', [bookingId, message]);

/** Record that the current truck is out and pass the request to the next best one. */
export async function offerToNextTruck(q, b) {
  if (b.truck_id) {
    await q('INSERT INTO booking_declines VALUES ($1,$2) ON CONFLICT DO NOTHING', [b.id, b.truck_id]);
  }
  const [next] = await findTrucks(q, {
    pickup: [b.pickup_lat, b.pickup_lng], tonnes: b.weight_t, type: b.truck_type, bookingId: b.id,
  });
  await q('UPDATE bookings SET status = $2, truck_id = $3, commission = NULL WHERE id = $1',
    [b.id, next ? 'requested' : 'no_truck', next?.id ?? null]);
  await addEvent(q, b.id, next ? `Booking sent to ${next.driver}` : 'No other truck is free right now');
}

const PHONES_SHARED = ['accepted', 'in_transit', 'delivered', 'completed'];

/** Full booking, only for its customer, its driver or an admin. */
export async function getBooking(id, user) {
  const b = await one(
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.company AS customer_company,
       d.id AS driver_id, d.name AS driver_name, d.phone AS driver_phone,
       t.make AS truck_make, t.plate AS truck_plate, t.lat AS truck_lat, t.lng AS truck_lng
     FROM bookings b JOIN users c ON c.id = b.customer_id
     LEFT JOIN trucks t ON t.id = b.truck_id LEFT JOIN users d ON d.id = t.owner_id
     WHERE b.id = $1`, [id]);
  const allowed = b && (user.role === 'admin' || b.customer_id === user.id || b.driver_id === user.id);
  if (!allowed) throw new HttpError(404, 'Booking not found.');
  // Phone numbers are shared only once a driver has accepted.
  if (user.role !== 'admin' && !PHONES_SHARED.includes(b.status)) {
    b.customer_phone = null;
    b.driver_phone = null;
    b.truck_plate = null;
  }
  // What PEZATRUCK earns is between it and the driver.
  if (user.role === 'customer') delete b.commission;
  // The truck's position is only followed while it is carrying this load.
  if (b.status !== 'in_transit') { b.truck_lat = null; b.truck_lng = null; }
  b.events = await query('SELECT message, created_at FROM booking_events WHERE booking_id = $1 ORDER BY id', [id]);
  return b;
}
