import { one, query } from './db.js';
import { hashPassword, normalisePhone } from './auth.js';
import { production, seedDemo } from './config.js';
import { TOWNS, routeBetween } from './roads.js';
import { commissionFor, priceFor } from './pricing.js';

// Starting rates in kwacha. These are placeholders: set your own in Admin > Rates.
const TYPES = [
  ['pickup', 'Pickup or van', 1.5, 250, 14],
  ['light', 'Light truck', 4, 500, 20],
  ['medium', 'Medium truck', 10, 900, 28],
  ['reefer', 'Refrigerated truck', 12, 1300, 38],
  ['tipper', 'Tipper', 20, 1100, 34],
  ['flatbed', 'Flatbed trailer', 30, 1500, 40],
  ['lowbed', 'Lowbed', 45, 3500, 60],
];

const addUser = (name, phone, hash, role, company = null) => one(
  'INSERT INTO users (name, phone, password_hash, role, company) VALUES ($1,$2,$3,$4,$5) RETURNING *',
  [name, phone, hash, role, company],
);

export async function seed() {
  for (const [i, t] of TYPES.entries()) {
    await query(`INSERT INTO truck_types (id,name,max_tonnes,base_fee,per_km,sort) VALUES ($1,$2,$3,$4,$5,$6)
                 ON CONFLICT (id) DO NOTHING`, [...t, i]);
  }
  for (const s of [['commission_pct', 12], ['premium_commission_pct', 8], ['premium_fee', 350]]) {
    await query('INSERT INTO settings VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', s);
  }

  if (await one('SELECT 1 FROM users LIMIT 1')) return;

  if (!seedDemo) {
    const phone = normalisePhone(process.env.ADMIN_PHONE ?? '');
    const password = process.env.ADMIN_PASSWORD ?? '';
    if (phone && password.length >= 10) await addUser('Administrator', phone, await hashPassword(password), 'admin');
    else if (production) throw new Error('Set ADMIN_PHONE and ADMIN_PASSWORD (10+ characters) in server/.env.');
    return;
  }

  // Demo data. All invented.
  const hash = await hashPassword('demo1234');
  await addUser('Demo Admin', '+260970000001', hash, 'admin');
  const customer = await addUser('Demo Customer', '+260970000002', hash, 'customer', 'Demo Hardware');

  const fleet = [
    ['Demo Driver', 'light', 'Isuzu NPR', 'DEMO 101', 4, 'Lusaka'],
    ['Mwansa B.', 'medium', 'Hino 500', 'DEMO 102', 10, 'Lusaka'],
    ['Chanda K.', 'pickup', 'Toyota Hilux', 'DEMO 103', 1, 'Lusaka'],
    ['Mutale P.', 'light', 'Mitsubishi Canter', 'DEMO 104', 3.5, 'Kabwe'],
    ['Banda J.', 'flatbed', 'Scania R420', 'DEMO 105', 30, 'Ndola'],
    ['Phiri L.', 'tipper', 'Howo 371', 'DEMO 106', 20, 'Kitwe'],
    ['Tembo S.', 'medium', 'Fuso Fighter', 'DEMO 107', 8, 'Chipata'],
    ['Zulu M.', 'reefer', 'UD Trucks Croner', 'DEMO 108', 12, 'Lusaka'],
    ['Mumba D.', 'lowbed', 'Volvo FH', 'DEMO 109', 45, 'Solwezi'],
    ['Sichone A.', 'pickup', 'Nissan NP300', 'DEMO 110', 1.2, 'Kitwe'],
    ['Hamoonga T.', 'light', 'Isuzu NPR', 'DEMO 111', 4, 'Choma'],
    ['Lungu R.', 'flatbed', 'Freightliner Columbia', 'DEMO 112', 28, 'Lusaka'],
  ];
  const trucks = [];
  for (const [i, [name, type, make, plate, cap, town]] of fleet.entries()) {
    const owner = await addUser(name, `+2609700000${i + 10}`, hash, 'driver');
    const [lat, lng] = TOWNS[town];
    trucks.push(await one(
      `INSERT INTO trucks (owner_id,type,make,plate,capacity_t,town,lat,lng,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [owner.id, type, make, plate, cap, town, lat, lng, i === 11 ? 'pending' : 'approved'],
    ));
  }

  // A few finished trips so ratings and the dashboard have something to show.
  const past = [
    [0, 'building', 'Lusaka', 'Kabwe', 3, 5, 9], [0, 'retail', 'Lusaka', 'Ndola', 2.5, 4, 6],
    [1, 'produce', 'Chipata', 'Lusaka', 8, 5, 5], [2, 'household', 'Lusaka', 'Kafue', 0.8, 4, 4],
    [4, 'machinery', 'Ndola', 'Solwezi', 22, 5, 3], [5, 'loose', 'Kitwe', 'Chingola', 18, 4, 2],
  ];
  for (const [i, [t, cargo, from, to, tonnes, rating, daysAgo]] of past.entries()) {
    const type = await one('SELECT * FROM truck_types WHERE id = $1', [trucks[t].type]);
    const route = routeBetween(TOWNS[from], TOWNS[to]);
    const price = priceFor(type, route.km, tonnes).total;
    await query(
      `INSERT INTO bookings (ref,customer_id,truck_id,truck_type,cargo_type,weight_t,pickup_town,pickup_address,pickup_lat,pickup_lng,
         dropoff_town,dropoff_address,dropoff_lat,dropoff_lng,pickup_date,distance_km,route,price,commission,payment_method,payment_status,
         status,progress,rating,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Town centre',$8,$9,$10,'Town centre',$11,$12,(now() - $13 * interval '1 day')::date,$14,$15,$16,$17,
         'mtn','released','completed',1,$18, now() - $13 * interval '1 day')`,
      [`PZ-DEMO${i + 1}`, customer.id, trucks[t].id, type.id, cargo, tonnes, from, ...TOWNS[from], to, ...TOWNS[to],
        daysAgo, route.km, JSON.stringify(route.points), price, commissionFor(price, 12), rating],
    );
  }
}
