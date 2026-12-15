import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PAY, PAY_STATUS, STATUS, day, kwacha, patch, phoneText, useAction, useApi } from '../api.js';
import { useApp } from '../App.jsx';
import { ErrorNote, Status } from '../components/ui.jsx';

const Table = ({ head, children, empty }) => (
  <div className="table"><table><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{children}</tbody></table>
    {!children?.length && <p>{empty}</p>}</div>
);

function Overview() {
  const { data: d, error } = useApi('/admin/overview', 10000);
  if (!d) return <ErrorNote>{error}</ErrorNote>;
  const t = d.totals;
  return (
    <div className="stack">
      <p className="lede">PEZATRUCK has earned <strong>{kwacha(t.commission)}</strong> in commission from <strong>{kwacha(t.value)}</strong> of completed trips.</p>
      <dl className="counts">
        {[['Waiting for a driver', t.waiting], ['Under way', t.active], ['Completed', t.completed], ['Approved trucks', d.fleet.approved], ['Trucks to check', d.fleet.pending]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <h2>Busiest routes</h2>
      <Table head={['Route', 'Bookings', 'Value']} empty="No bookings yet.">
        {d.routes.map((r) => <tr key={r.pickup_town + r.dropoff_town}><td>{r.pickup_town} to {r.dropoff_town}</td><td>{r.trips}</td><td>{kwacha(r.value)}</td></tr>)}
      </Table>
    </div>
  );
}

function Bookings() {
  const { data, error } = useApi('/admin/bookings', 10000);
  return (<><ErrorNote>{error}</ErrorNote>
    <Table head={['Booking', 'Route', 'Customer', 'Driver', 'Status', 'Price', 'Commission', 'Payment']} empty={data ? 'No bookings yet.' : 'Loading…'}>
      {data?.map((b) => (
        <tr key={b.id}><td><Link to={`/bookings/${b.id}`}>{b.ref}</Link><small>{day(b.created_at)}</small></td><td>{b.pickup_town} to {b.dropoff_town}</td><td>{b.customer}</td><td>{b.driver ?? 'None'}</td>
          <td><Status value={b.status}>{STATUS[b.status]}</Status></td><td>{kwacha(b.price)}</td><td>{b.commission == null ? '' : kwacha(b.commission)}</td><td>{PAY[b.payment_method]}<small>{PAY_STATUS[b.payment_status]}</small></td></tr>
      ))}
    </Table></>);
}

function Trucks() {
  const { reference } = useApp();
  const { data, error, reload } = useApi('/admin/trucks');
  const { busy, error: failed, run } = useAction();
  const set = (id, status) => run(async () => { await patch(`/admin/trucks/${id}`, { status }); await reload(); });
  return (<><p>Check the owner's licence, insurance and fitness certificate before approving a truck.</p><ErrorNote>{error ?? failed}</ErrorNote>
    <Table head={['Truck', 'Type', 'Capacity', 'Owner', 'Town', 'Status', 'Decision']} empty={data ? 'No trucks registered yet.' : 'Loading…'}>
      {data?.map((t) => (
        <tr key={t.id}><td>{t.make}<small>{t.plate}</small></td><td>{reference.types.find((x) => x.id === t.type)?.name}</td><td>{t.capacity_t} t</td><td>{t.owner}<small>{phoneText(t.phone)}</small></td><td>{t.town}</td>
          <td><Status value={t.status}>{{ pending: 'To check', approved: 'Approved', rejected: 'Rejected' }[t.status]}</Status></td>
          <td className="nowrap">{t.status !== 'approved' && <button className="button small" disabled={busy} onClick={() => set(t.id, 'approved')}>Approve</button>} {t.status !== 'rejected' && <button className="button small quiet" disabled={busy} onClick={() => set(t.id, 'rejected')}>Reject</button>}</td></tr>
      ))}
    </Table></>);
}

/** A number that saves when the person leaves the field or presses Enter. */
function NumberCell({ value, label, max, save }) {
  const [v, setV] = useState(String(value));
  const [note, setNote] = useState(null);
  const commit = async () => {
    if (v === String(value)) return;
    try { await save(v.trim() === '' ? NaN : Number(v)); setNote('Saved'); } catch (e) { setNote(e.message); }
  };
  return <span className="number"><input type="number" min="0" max={max} aria-label={label} value={v} onChange={(e) => { setV(e.target.value); setNote(null); }} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /><small role="status">{note}</small></span>;
}

function People() {
  const { user } = useApp();
  const { data, error, reload } = useApi('/admin/users');
  const { busy, error: failed, run } = useAction();
  return (<><p>Set a discount for companies on a corporate package. It applies to every new booking they make.</p><ErrorNote>{error ?? failed}</ErrorNote>
    <Table head={['Name', 'Phone', 'Account', 'Joined', 'Discount %', 'Access']} empty="Loading…">
      {data?.map((u) => (
        <tr key={u.id}><td>{u.name}<small>{u.company}</small></td><td>{phoneText(u.phone)}</td><td>{{ customer: 'Customer', driver: 'Truck owner', admin: 'Admin' }[u.role]}</td><td>{day(u.created_at)}</td>
          <td>{u.role === 'customer' && <NumberCell value={u.discount_pct} max="50" label={`Discount for ${u.name}`} save={async (discount_pct) => { await patch(`/admin/users/${u.id}`, { discount_pct }); await reload(); }} />}</td>
          <td>{u.id !== user.id && <button className="button small quiet" disabled={busy} onClick={() => run(async () => { await patch(`/admin/users/${u.id}`, { active: !u.active }); await reload(); })}>{u.active ? 'Suspend' : 'Restore'}</button>}</td></tr>
      ))}
    </Table></>);
}

const SETTING = { commission_pct: 'Commission, %', premium_commission_pct: 'Commission for premium drivers, %', premium_fee: 'Premium fee per month, K' };
function Rates() {
  const { data, error, reload } = useApi('/admin/rates');
  if (!data) return <ErrorNote>{error}</ErrorNote>;
  const save = (t, change) => patch(`/admin/rates/${t.id}`, { base_fee: t.base_fee, per_km: t.per_km, ...change }).then(reload);
  return (
    <div className="stack">
      <p>New prices apply to new bookings only. The rates that came with the app are examples, so set your own before launch.</p>
      <Table head={['Truck type', 'Base fee, K', 'Per km, K']}>
        {data.types.map((t) => <tr key={t.id}><td>{t.name}</td><td><NumberCell value={t.base_fee} label={`${t.name} base fee`} save={(base_fee) => save(t, { base_fee })} /></td><td><NumberCell value={t.per_km} label={`${t.name} rate per km`} save={(per_km) => save(t, { per_km })} /></td></tr>)}
      </Table>
      <Table head={['Setting', 'Value']}>
        {data.settings.map((s) => <tr key={s.key}><td>{SETTING[s.key]}</td><td><NumberCell value={s.value} label={SETTING[s.key]} save={(value) => patch(`/admin/settings/${s.key}`, { value }).then(reload)} /></td></tr>)}
      </Table>
    </div>
  );
}

const TABS = { overview: ['Overview', Overview], bookings: ['Bookings', Bookings], trucks: ['Trucks', Trucks], people: ['People', People], rates: ['Rates', Rates] };
export default function Admin() {
  const [params] = useSearchParams();
  const tab = TABS[params.get('tab')] ? params.get('tab') : 'overview';
  const Panel = TABS[tab][1];
  return (
    <div className="page">
      <h1>Dashboard</h1>
      <nav className="tabs" aria-label="Dashboard sections">{Object.entries(TABS).map(([id, [name]]) => <Link key={id} to={`?tab=${id}`} aria-current={id === tab ? 'page' : undefined}>{name}</Link>)}</nav>
      <Panel />
    </div>
  );
}
