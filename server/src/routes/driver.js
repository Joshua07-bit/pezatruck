import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db.js';
import { publicUser, requireRole } from '../auth.js';
import { production } from '../config.js';
import { HttpError, idParam, parse } from '../http.js';
import { commissionFor } from '../pricing.js';
import { TOWNS, nearestTown, pointAlong, progressAt } from '../roads.js';
import { addEvent, getBooking, offerToNextTruck } from '../jobs.js';

const router = Router();
router.use(requireRole('driver'));

const commissionPct = async (q, user) => {
  const key = publicUser(user).premium ? 'premium_commission_pct' : 'commission_pct';
  return (await q('SELECT value FROM settings WHERE key = $1', [key]))[0].value;
};

router.get('/', async (req, res) => {
  const trucks = await query('SELECT * FROM trucks WHERE owner_id = $1 ORDER BY id', [req.user.id]);
  const jobs = await query(
    `SELECT b.id, b.ref, b.status, b.truck_id, b.pickup_town, b.pickup_address, b.dropoff_town, b.dropoff_address, b.cargo_type,
       b.description, b.weight_t, b.distance_km, b.price, b.commission, b.pickup_date, b.payment_method, b.payment_status, b.progress, b.rating,
       t.plate, c.name AS customer_name,
       CASE WHEN b.status = 'requested' THEN NULL ELSE c.phone END AS customer_phone
     FROM bookings b JOIN trucks t ON t.id = b.truck_id JOIN users c ON c.id = b.customer_id
     WHERE t.owner_id = $1 AND b.status <> 'cancelled' ORDER BY b.id DESC LIMIT 100`, [req.user.id]);
  const earned = await one(
    `SELECT coalesce(sum(b.price - b.commission),0)::int AS total, count(*)::int AS trips
     FROM bookings b JOIN trucks t ON t.id = b.truck_id WHERE t.owner_id = $1 AND b.status = 'completed'`, [req.user.id]);
  const settings = Object.fromEntries((await query('SELECT * FROM settings')).map((s) => [s.key, s.value]));
  res.json({ trucks, jobs, earned, commission_pct: await commissionPct(query, req.user), settings, demo: !production });
});

const NewTruck = z.object({
  type: z.string('Choose the truck type.'),
  make: z.string('Enter the make and model.').trim().min(2, 'Enter the make and model.').max(60, 'Use a shorter make and model.'),
  plate: z.string('Enter the number plate.').trim().toUpperCase().regex(/^[A-Z0-9 ]{3,12}$/, 'Enter the number plate, for example BAC 1234.'),
  capacity_t: z.number('Enter the capacity in tonnes.').positive('Enter the capacity in tonnes.'),
  town: z.enum(Object.keys(TOWNS), 'Choose the town where the truck is based.'),
});

router.post('/trucks', async (req, res) => {
  const d = parse(NewTruck, req.body);
  const type = await one('SELECT * FROM truck_types WHERE id = $1', [d.type]);
  if (!type) throw new HttpError(400, 'Choose the truck type.');
  if (d.capacity_t > type.max_tonnes) throw new HttpError(400, `${type.name} carries up to ${type.max_tonnes} tonnes. Choose a bigger type or lower the capacity.`);
  const truck = await one(
    `INSERT INTO trucks (owner_id,type,make,plate,capacity_t,town,lat,lng) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (plate) DO NOTHING RETURNING *`,
    [req.user.id, d.type, d.make, d.plate, d.capacity_t, d.town, ...TOWNS[d.town]]);
  if (!truck) throw new HttpError(409, 'A truck with that number plate is already registered.');
  res.status(201).json(truck);
});

router.patch('/trucks/:id', async (req, res) => {
  const { available } = parse(z.object({ available: z.boolean('Choose available or not.') }), req.body);
  const truck = await one('UPDATE trucks SET available = $1 WHERE id = $2 AND owner_id = $3 RETURNING *', [available, idParam(req), req.user.id]);
  if (!truck) throw new HttpError(404, 'Truck not found.');
  res.json(truck);
});

// Test mode: a real version must charge the fee first (see payments.js).
router.post('/premium', async (req, res) => {
  if (production) throw new HttpError(503, 'Premium opens once payments are connected.');
  const user = await one(
    `UPDATE users SET premium_until = greatest(coalesce(premium_until, now()), now()) + interval '30 days' WHERE id = $1 RETURNING *`, [req.user.id]);
  res.json(publicUser(user));
});

function action(name, schema, handler) {
  router.post(`/jobs/:id/${name}`, async (req, res) => {
    const id = idParam(req);
    const body = parse(schema, req.body);
    const stillMine = await tx(async (q) => {
      const [b] = await q(
        `SELECT b.* FROM bookings b JOIN trucks t ON t.id = b.truck_id
         WHERE b.id = $1 AND t.owner_id = $2 FOR UPDATE OF b`, [id, req.user.id]);
      if (!b) throw new HttpError(404, 'This job is no longer assigned to you.');
      return (await handler(q, b, body, req)) !== false;
    });
    res.json(stillMine ? await getBooking(id, req.user) : { ok: true });
  });
}
const none = z.object({});

action('accept', none, async (q, b, _body, req) => {
  if (b.status !== 'requested') throw new HttpError(409, 'This request is no longer open.');
  const [busy] = await q(`SELECT 1 FROM bookings WHERE truck_id = $1 AND status IN ('accepted','in_transit')`, [b.truck_id]);
  if (busy) throw new HttpError(409, 'Finish the current job on this truck first.');
  await q(`UPDATE bookings SET status = 'accepted', commission = $2 WHERE id = $1`, [b.id, commissionFor(b.price, await commissionPct(q, req.user))]);
  await addEvent(q, b.id, `${req.user.name} accepted the booking`);
});

// Works before accepting, or after accepting if the driver can no longer make it.
action('decline', none, async (q, b, _body, req) => {
  if (!['requested', 'accepted'].includes(b.status)) throw new HttpError(409, 'This trip has already started.');
  await addEvent(q, b.id, `${req.user.name} is not available`);
  await offerToNextTruck(q, b);
  return false;
});

action('start', none, async (q, b) => {
  if (b.status !== 'accepted') throw new HttpError(409, 'Accept the job before starting it.');
  await q(`UPDATE bookings SET status = 'in_transit' WHERE id = $1`, [b.id]);
  await q('UPDATE trucks SET lat = $2, lng = $3 WHERE id = $1', [b.truck_id, b.pickup_lat, b.pickup_lng]);
  await addEvent(q, b.id, `Goods loaded. Truck left ${b.pickup_town}`);
});

async function moveTruck(q, b, position, progress) {
  await q('UPDATE trucks SET lat = $2, lng = $3, town = $4 WHERE id = $1', [b.truck_id, ...position, nearestTown(position)]);
  await q('UPDATE bookings SET progress = $2 WHERE id = $1', [b.id, progress]);
}

action('location', z.object({
  lat: z.number('Location missing.').min(-90).max(90), lng: z.number('Location missing.').min(-180).max(180),
}), async (q, b, { lat, lng }) => {
  if (b.status !== 'in_transit') throw new HttpError(409, 'Location is only shared during a trip.');
  await moveTruck(q, b, [lat, lng], progressAt(b.route, [lat, lng]));
});

// Development only: pretend to drive, one twelfth of the route per call.
action('simulate', none, async (q, b) => {
  if (production) throw new HttpError(404, 'Not found.');
  if (b.status !== 'in_transit') throw new HttpError(409, 'Start the trip first.');
  const progress = Math.min(1, b.progress + 1 / 12);
  await moveTruck(q, b, pointAlong(b.route, progress), progress);
});

action('deliver', none, async (q, b) => {
  if (b.status !== 'in_transit') throw new HttpError(409, 'Start the trip first.');
  await moveTruck(q, b, [b.dropoff_lat, b.dropoff_lng], 1);
  await q(`UPDATE bookings SET status = 'delivered' WHERE id = $1`, [b.id]);
  await addEvent(q, b.id, `Arrived in ${b.dropoff_town}. Waiting for customer to confirm`);
});

export default router;
