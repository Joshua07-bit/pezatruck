import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../db.js';
import { requireRole } from '../auth.js';
import { HttpError, idParam, parse } from '../http.js';

const router = Router();
router.use(requireRole('admin'));

router.get('/overview', async (_req, res) => {
  const totals = await one(
    `SELECT count(*)::int AS bookings,
       count(*) FILTER (WHERE status IN ('requested','no_truck'))::int AS waiting,
       count(*) FILTER (WHERE status IN ('accepted','in_transit','delivered'))::int AS active,
       count(*) FILTER (WHERE status = 'completed')::int AS completed,
       coalesce(sum(price) FILTER (WHERE status = 'completed'),0)::int AS value,
       coalesce(sum(commission) FILTER (WHERE status = 'completed'),0)::int AS commission
     FROM bookings`);
  const fleet = await one(
    `SELECT count(*) FILTER (WHERE status = 'approved')::int AS approved, count(*) FILTER (WHERE status = 'pending')::int AS pending FROM trucks`);
  const routes = await query(
    `SELECT pickup_town, dropoff_town, count(*)::int AS trips, sum(price)::int AS value FROM bookings
     WHERE status <> 'cancelled' GROUP BY 1,2 ORDER BY 3 DESC, 4 DESC LIMIT 6`);
  res.json({ totals, fleet, routes });
});

router.get('/bookings', async (_req, res) => res.json(await query(
  `SELECT b.id, b.ref, b.status, b.pickup_town, b.dropoff_town, b.price, b.commission, b.payment_method, b.payment_status, b.created_at,
     c.name AS customer, d.name AS driver
   FROM bookings b JOIN users c ON c.id = b.customer_id LEFT JOIN trucks t ON t.id = b.truck_id LEFT JOIN users d ON d.id = t.owner_id
   ORDER BY b.id DESC LIMIT 200`)));

router.get('/trucks', async (_req, res) => res.json(await query(
  `SELECT t.*, u.name AS owner, u.phone FROM trucks t JOIN users u ON u.id = t.owner_id ORDER BY (t.status = 'pending') DESC, t.id DESC LIMIT 500`)));

router.patch('/trucks/:id', async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['approved', 'rejected'], 'Approve or reject the truck.') }), req.body);
  const t = await one('UPDATE trucks SET status = $1 WHERE id = $2 RETURNING *', [status, idParam(req)]);
  if (!t) throw new HttpError(404, 'Truck not found.');
  res.json(t);
});

router.get('/users', async (_req, res) => res.json(await query(
  `SELECT id, name, phone, company, role, active, discount_pct, premium_until, created_at FROM users ORDER BY id DESC LIMIT 500`)));

router.patch('/users/:id', async (req, res) => {
  const id = idParam(req);
  const d = parse(z.object({
    active: z.boolean().optional(),
    discount_pct: z.number().int('Use a whole number.').min(0, 'Use 0 to 50.').max(50, 'Use 0 to 50.').optional(),
  }), req.body);
  if (id === req.user.id) throw new HttpError(400, 'You cannot change your own account here.');
  const u = await one(
    `UPDATE users SET active = coalesce($1, active), discount_pct = coalesce($2, discount_pct) WHERE id = $3
     RETURNING id, name, active, discount_pct`, [d.active ?? null, d.discount_pct ?? null, id]);
  if (!u) throw new HttpError(404, 'User not found.');
  res.json(u);
});

router.get('/rates', async (_req, res) => res.json({
  types: await query('SELECT * FROM truck_types ORDER BY sort'),
  settings: await query('SELECT * FROM settings ORDER BY key'),
}));

const kwacha = z.number('Enter a whole number.').int('Enter a whole number.').min(0, 'Enter 0 or more.').max(1000000, 'That number is too large.');
router.patch('/rates/:type', async (req, res) => {
  const d = parse(z.object({ base_fee: kwacha, per_km: kwacha }), req.body);
  const t = await one('UPDATE truck_types SET base_fee = $1, per_km = $2 WHERE id = $3 RETURNING *', [d.base_fee, d.per_km, req.params.type]);
  if (!t) throw new HttpError(404, 'Truck type not found.');
  res.json(t);
});
router.patch('/settings/:key', async (req, res) => {
  const { value } = parse(z.object({ value: kwacha }), req.body);
  if (req.params.key.endsWith('_pct') && value > 50) throw new HttpError(400, 'Commission can be at most 50%.');
  const s = await one('UPDATE settings SET value = $1 WHERE key = $2 RETURNING *', [value, req.params.key]);
  if (!s) throw new HttpError(404, 'Setting not found.');
  res.json(s);
});

export default router;
