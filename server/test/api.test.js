import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
const { openDb, closeDb } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
const { createApp } = await import('../src/app.js');
const { TOWNS, routeBetween } = await import('../src/roads.js');

let server, base;
const tokens = {};

async function call(who, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who && { Authorization: `Bearer ${tokens[who]}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
const at = (town) => ({ lat: TOWNS[town][0], lng: TOWNS[town][1], address: 'Plot 1' });
const trip = (over = {}) => ({
  pickup: at('Lusaka'), dropoff: at('Kitwe'), cargo_type: 'building', weight_t: 3, truck_type: 'light',
  pickup_date: '2099-01-01', payment_method: 'mtn', ...over,
});

before(async () => {
  await openDb({ memory: true });
  await seed();
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
  for (const [who, phone] of [['admin', '0970000001'], ['customer', '0970000002'], ['driver', '0970000010'], ['kabwe', '0970000013'], ['choma', '0970000020']]) {
    tokens[who] = (await call(null, 'POST', '/auth/login', { phone, password: 'demo1234' })).data.token;
    assert.ok(tokens[who], who);
  }
});
after(async () => { server.close(); server.closeAllConnections(); await closeDb(); });

test('road distances follow the road network', () => {
  const r = routeBetween(TOWNS.Lusaka, TOWNS.Kitwe);
  assert.equal(r.km, 139 + 65 + 115 + 60);
  assert.deepEqual(r.via, ['Kabwe', 'Kapiri Mposhi', 'Ndola']);
  const towns = Object.values(TOWNS);
  for (const a of towns) for (const b of towns) assert.ok(Number.isFinite(routeBetween(a, b).km));
});

test('quote offers only suitable trucks, nearest first', async () => {
  const { status, data } = await call(null, 'POST', '/bookings/quote', trip());
  assert.equal(status, 200);
  assert.ok(data.options.every((o) => o.max_tonnes >= 3));
  const light = data.options.find((o) => o.type === 'light');
  assert.equal(light.price.total, 500 + Math.round(379 * 20 * (0.75 + 0.25 * 0.75)));
  assert.equal(light.trucks[0].driver, 'Demo Driver');
});

test('bad input is refused with a message', async () => {
  assert.equal((await call(null, 'POST', '/bookings/quote', {})).status, 400);
  assert.equal((await call(null, 'POST', '/bookings/quote', trip({ weight_t: 80 }))).status, 400);
  assert.equal((await call('customer', 'POST', '/bookings', trip({ pickup_date: '2020-01-01' }))).status, 400);
  assert.equal((await call('customer', 'POST', '/bookings', trip({ cargo_type: 'loose' }))).status, 400);
  assert.equal((await call(null, 'POST', '/auth/register', { name: 'Eve X', phone: '0971111111', password: 'longenough', role: 'admin' })).status, 400);
});

test('roles are enforced', async () => {
  assert.equal((await call(null, 'POST', '/bookings', trip())).status, 401);
  assert.equal((await call('driver', 'POST', '/bookings', trip())).status, 403);
  assert.equal((await call('customer', 'GET', '/admin/users')).status, 403);
  assert.equal((await call('driver', 'GET', '/admin/overview')).status, 403);
});

test('full journey: book, accept, pay, drive, deliver, confirm, rate', async () => {
  const { status, data: b } = await call('customer', 'POST', '/bookings', { ...trip(), price: 1 });
  assert.equal(status, 201);
  assert.ok(b.price > 5000, 'price sent by the browser is ignored');
  assert.equal(b.driver_phone, null, 'phone hidden until accepted');
  const job = (a, who = 'driver', body) => call(who, 'POST', `/driver/jobs/${b.id}/${a}`, body);
  const mine = (a, body) => call('customer', 'POST', `/bookings/${b.id}/${a}`, body);

  assert.equal((await job('accept', 'kabwe')).status, 404, 'another driver cannot take it');
  assert.equal((await call('kabwe', 'GET', `/bookings/${b.id}`)).status, 404);
  assert.equal((await mine('pay')).status, 409, 'cannot pay before acceptance');
  assert.equal((await job('start')).status, 409);

  const accepted = await job('accept');
  assert.equal(accepted.data.status, 'accepted');
  assert.equal(accepted.data.commission, Math.round(b.price * 0.12));
  assert.equal((await mine('pay')).data.payment_status, 'held');
  assert.equal((await mine('pay')).status, 409, 'cannot pay twice');
  assert.equal((await job('start')).data.status, 'in_transit');
  assert.equal((await mine('cancel')).status, 409);

  const [lat, lng] = TOWNS.Kabwe;
  await job('location', 'driver', { lat, lng });
  const seen = (await call('customer', 'GET', `/bookings/${b.id}`)).data;
  assert.equal(seen.truck_lat, lat);
  assert.ok(seen.progress > 0.3 && seen.progress < 0.45);
  assert.equal(seen.commission, undefined);

  assert.equal((await mine('confirm')).status, 409);
  assert.equal((await job('deliver')).data.status, 'delivered');
  const done = (await mine('confirm')).data;
  assert.equal(done.status, 'completed');
  assert.equal(done.payment_status, 'released');
  assert.equal((await mine('rate', { rating: 5 })).data.rating, 5);
  assert.equal((await mine('rate', { rating: 1 })).status, 409);
});

test('a declined job moves to the next truck, then runs out, then can be retried', async () => {
  const { data: b } = await call('customer', 'POST', '/bookings', trip({ pickup: at('Kabwe') }));
  assert.equal(b.driver_name, 'Mutale P.');
  const order = { 'Mutale P.': 'kabwe', 'Demo Driver': 'driver', 'Hamoonga T.': 'choma' };
  let now = b;
  for (let i = 0; i < 3; i++) {
    assert.equal((await call(order[now.driver_name], 'POST', `/driver/jobs/${b.id}/decline`)).status, 200);
    now = (await call('customer', 'GET', `/bookings/${b.id}`)).data;
  }
  assert.equal(now.status, 'no_truck');
  now = (await call('customer', 'POST', `/bookings/${b.id}/rematch`)).data;
  assert.equal(now.status, 'requested');
  assert.equal((await call('customer', 'POST', `/bookings/${b.id}/cancel`)).data.status, 'cancelled');
});

test('new truck needs approval before it can be booked; suspension logs a user out', async () => {
  const reg = await call(null, 'POST', '/auth/register', { name: 'New Owner', phone: '+260 96 555 5555', password: 'longenough', role: 'driver' });
  tokens.fresh = reg.data.token;
  assert.equal(reg.data.user.phone, '+260965555555');
  const { data: truck } = await call('fresh', 'POST', '/driver/trucks', { type: 'lowbed', make: 'Volvo FH', plate: 'bac 1234', capacity_t: 40, town: 'Mongu' });
  const load = trip({ pickup: at('Mongu'), dropoff: at('Lusaka'), cargo_type: 'machinery', weight_t: 35 });
  const drivers = async () => (await call(null, 'POST', '/bookings/quote', load)).data.options[0].trucks.map((t) => t.driver);
  assert.ok(!(await drivers()).includes('New Owner'));
  assert.equal((await call('admin', 'PATCH', `/admin/trucks/${truck.id}`, { status: 'approved' })).status, 200);
  assert.equal((await drivers())[0], 'New Owner');
  await call('admin', 'PATCH', `/admin/users/${reg.data.user.id}`, { active: false });
  assert.equal((await call('fresh', 'GET', '/driver')).status, 401);
  assert.ok(!(await drivers()).includes('New Owner'));
});

test('corporate discount and premium commission apply', async () => {
  const me = (await call('customer', 'GET', '/auth/me')).data;
  await call('admin', 'PATCH', `/admin/users/${me.id}`, { discount_pct: 10 });
  await call('driver', 'POST', '/driver/premium');
  const { data: b } = await call('customer', 'POST', '/bookings', trip({ dropoff: at('Kabwe') }));
  const full = 500 + Math.round(139 * 20 * (0.75 + 0.25 * 0.75));
  assert.equal(b.price, full - Math.round(full * 0.1));
  // This job may go to any light truck, so accept as whoever was matched.
  const who = { 'Mutale P.': 'kabwe', 'Demo Driver': 'driver', 'Hamoonga T.': 'choma' }[b.driver_name];
  const { data: a } = await call(who, 'POST', `/driver/jobs/${b.id}/accept`);
  assert.equal(a.commission, Math.round(b.price * (who === 'driver' ? 0.08 : 0.12)));
});
