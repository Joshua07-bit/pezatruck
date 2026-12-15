import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db.js';
import { requireRole } from '../auth.js';
import { HttpError, idParam, parse } from '../http.js';
import { CARGO, priceFor } from '../pricing.js';
import { findTrucks } from '../matching.js';
import { nearestTown, routeBetween } from '../roads.js';
import { addEvent, getBooking, offerToNextTruck } from '../jobs.js';
import * as payments from '../payments.js';

const router = Router();

const place = (what) => z.object({
  lat: z.number(`Choose the ${what} town.`).min(-18.2, 'Pick a place inside Zambia.').max(-8, 'Pick a place inside Zambia.'),
  lng: z.number(`Choose the ${what} town.`).min(21.9, 'Pick a place inside Zambia.').max(33.8, 'Pick a place inside Zambia.'),
  address: z.string().trim().max(200, 'Use a shorter address.').default(''),
}, `Choose the ${what} town.`);

const Trip = z.object({
  pickup: place('pickup'),
  dropoff: place('delivery'),
  cargo_type: z.enum(Object.keys(CARGO), 'Choose what you are sending.'),
  weight_t: z.number('Enter the weight in tonnes.').min(0.01, 'Enter the weight in tonnes.').max(45, 'The largest truck carries 45 tonnes. Split the load into several bookings.'),
});

const latlng = (p) => [p.lat, p.lng];

// Distance, price per truck type, and the best trucks for each. Open to visitors.
router.post('/quote', async (req, res) => {
  const d = parse(Trip, req.body);
  const route = routeBetween(latlng(d.pickup), latlng(d.dropoff));
  const types = await query('SELECT * FROM truck_types WHERE max_tonnes >= $1', [d.weight_t]);
  const trucks = await findTrucks(query, { pickup: latlng(d.pickup), tonnes: d.weight_t });
  const discount = req.user?.role === 'customer' ? req.user.discount_pct : 0;
  const options = CARGO[d.cargo_type].trucks
    .map((id) => types.find((t) => t.id === id))
    .filter(Boolean)
    .map((t) => ({
      type: t.id, name: t.name, max_tonnes: t.max_tonnes,
      price: priceFor(t, route.km, d.weight_t, discount),
      trucks: trucks.filter((x) => x.type === t.id).slice(0, 4),
    }))
    .sort((a, b) => (b.trucks.length > 0) - (a.trucks.length > 0) || a.price.total - b.price.total);
  res.json({ ...route, hours: Math.max(0.5, Math.round((route.km / 55) * 2) / 2), options });
});

const NewBooking = Trip.extend({
  truck_type: z.string('Choose a truck.'),
  truck_id: z.number().int().optional(),
  description: z.string().trim().max(500, 'Use a shorter description.').default(''),
  pickup_date: z.iso.date('Choose a pickup date.'),
  payment_method: z.enum(['mtn', 'airtel', 'zamtel', 'card', 'cash'], 'Choose how you will pay.'),
});

router.post('/', requireRole('customer'), async (req, res) => {
  const d = parse(NewBooking, req.body);
  if (!d.pickup.address || !d.dropoff.address) throw new HttpError(400, 'Add the pickup and delivery addresses so the driver can find you.');
  const today = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // Zambia is UTC+2
  if (d.pickup_date < today) throw new HttpError(400, 'Choose a pickup date from today onwards.');
  if (!CARGO[d.cargo_type].trucks.includes(d.truck_type)) throw new HttpError(400, 'That truck is not suitable for this cargo.');
  const type = await one('SELECT * FROM truck_types WHERE id = $1 AND max_tonnes >= $2', [d.truck_type, d.weight_t]);
  if (!type) throw new HttpError(400, 'That truck is too small for this load.');

  // The price is always worked out here, never taken from the browser.
  const from = latlng(d.pickup);
  const to = latlng(d.dropoff);
  const route = routeBetween(from, to);
  const price = priceFor(type, route.km, d.weight_t, req.user.discount_pct).total;

  const id = await tx(async (q) => {
    const matches = await findTrucks(q, { pickup: from, tonnes: d.weight_t, type: type.id });
    const truck = d.truck_id ? matches.find((t) => t.id === d.truck_id) : matches[0];
    if (!truck) throw new HttpError(409, d.truck_id ? 'That truck was just taken. Choose another one.' : 'No truck of this type is free right now. Choose another type.');
    const ref = `PZ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const [b] = await q(
      `INSERT INTO bookings (ref,customer_id,truck_id,truck_type,cargo_type,description,weight_t,pickup_town,pickup_address,pickup_lat,pickup_lng,
         dropoff_town,dropoff_address,dropoff_lat,dropoff_lng,pickup_date,distance_km,route,price,payment_method)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [ref, req.user.id, truck.id, type.id, d.cargo_type, d.description, d.weight_t, nearestTown(from), d.pickup.address, ...from,
        nearestTown(to), d.dropoff.address, ...to, d.pickup_date, route.km, JSON.stringify(route.points), price, d.payment_method],
    );
    await addEvent(q, b.id, `Booking sent to ${truck.driver}`);
    return b.id;
  });
  res.status(201).json(await getBooking(id, req.user));
});

router.get('/', requireRole('customer'), async (req, res) => {
  res.json(await query(
    `SELECT b.id, b.ref, b.status, b.pickup_town, b.dropoff_town, b.cargo_type, b.weight_t, b.price, b.pickup_date, b.distance_km, b.truck_type
     FROM bookings b WHERE b.customer_id = $1 ORDER BY b.id DESC LIMIT 100`, [req.user.id]));
});

router.get('/:id', requireRole('customer', 'driver', 'admin'), async (req, res) => {
  res.json(await getBooking(idParam(req), req.user));
});

/** Customer actions: lock the booking, check the rule, change it. */
function action(name, schema, handler) {
  router.post(`/:id/${name}`, requireRole('customer'), async (req, res) => {
    const id = idParam(req);
    const body = parse(schema, req.body);
    await tx(async (q) => {
      const [b] = await q('SELECT * FROM bookings WHERE id = $1 AND customer_id = $2 FOR UPDATE', [id, req.user.id]);
      if (!b) throw new HttpError(404, 'Booking not found.');
      await handler(q, b, body);
    });
    res.json(await getBooking(id, req.user));
  });
}
const none = z.object({});

action('pay', none, async (q, b) => {
  if (b.payment_method === 'cash') throw new HttpError(400, 'This booking is paid in cash on delivery.');
  if (b.payment_status !== 'unpaid') throw new HttpError(409, 'This booking is already paid.');
  if (!['accepted', 'in_transit', 'delivered'].includes(b.status)) throw new HttpError(409, 'You can pay once a driver has accepted.');
  await payments.charge({ ref: b.ref, amount: b.price, method: b.payment_method });
  await q(`UPDATE bookings SET payment_status = 'held' WHERE id = $1`, [b.id]);
  await addEvent(q, b.id, 'Payment received. Held until you confirm delivery');
});

action('rematch', none, async (q, b) => {
  if (!['requested', 'no_truck'].includes(b.status)) throw new HttpError(409, 'A driver has already accepted this booking.');
  // With nobody left, start again: trucks may have become free or changed their mind.
  if (b.status === 'no_truck') await q('DELETE FROM booking_declines WHERE booking_id = $1', [b.id]);
  await offerToNextTruck(q, b);
});

action('cancel', none, async (q, b) => {
  if (!['requested', 'no_truck', 'accepted'].includes(b.status)) throw new HttpError(409, 'This trip has already started and cannot be cancelled here.');
  const refunded = b.payment_status === 'held';
  if (refunded) await payments.refund({ ref: b.ref, amount: b.price });
  await q(`UPDATE bookings SET status = 'cancelled', payment_status = $2 WHERE id = $1`, [b.id, refunded ? 'refunded' : b.payment_status]);
  await addEvent(q, b.id, refunded ? 'Cancelled by customer and refunded' : 'Cancelled by customer');
});

action('confirm', none, async (q, b) => {
  if (b.status !== 'delivered') throw new HttpError(409, 'The driver has not marked this as delivered yet.');
  if (b.payment_method !== 'cash') {
    if (b.payment_status !== 'held') throw new HttpError(409, 'Pay for this booking before confirming delivery.');
    await payments.payOut({ ref: b.ref, amount: b.price - b.commission });
  }
  await q(`UPDATE bookings SET status = 'completed', payment_status = 'released' WHERE id = $1`, [b.id]);
  await addEvent(q, b.id, 'Delivery confirmed by customer');
});

action('rate', z.object({ rating: z.number('Choose 1 to 5 stars.').int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.') }), async (q, b, { rating }) => {
  if (b.status !== 'completed') throw new HttpError(409, 'You can rate the trip after confirming delivery.');
  if (b.rating) throw new HttpError(409, 'You have already rated this trip.');
  await q('UPDATE bookings SET rating = $2 WHERE id = $1', [b.id, rating]);
});

export default router;
