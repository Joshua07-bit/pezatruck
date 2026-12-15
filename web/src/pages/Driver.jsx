import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PAY, PAY_STATUS, STATUS, day, kwacha, patch, phoneText, post, tonnes, useAction, useApi } from '../api.js';
import { useApp } from '../App.jsx';
import { ErrorNote, Facts, Field, Status } from '../components/ui.jsx';
import TruckArt from '../components/TruckArt.jsx';

const ACTIVE = ['accepted', 'in_transit', 'delivered'];

function Job({ job, data, reload }) {
  const { reference } = useApp();
  const { busy, error, run } = useAction();
  const [tracking, setTracking] = useState(null); // 'gps' | 'demo'
  const [trackError, setTrackError] = useState(null);
  const progress = useRef(job.progress);
  progress.current = job.progress;
  const act = (name) => run(async () => { await post(`/driver/jobs/${job.id}/${name}`); await reload(); });

  useEffect(() => {
    if (job.status !== 'in_transit' || !tracking) return undefined;
    setTrackError(null);
    if (tracking === 'demo') {
      const t = setInterval(async () => {
        if (progress.current >= 1) { setTracking(null); return; }
        try { await post(`/driver/jobs/${job.id}/simulate`); await reload(); } catch (e) { setTrackError(e.message); setTracking(null); }
      }, 2000);
      return () => clearInterval(t);
    }
    let last = 0;
    const watch = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        if (Date.now() - last < 10000) return; // at most every 10 seconds, to save data
        last = Date.now();
        try { await post(`/driver/jobs/${job.id}/location`, { lat: coords.latitude, lng: coords.longitude }); setTrackError(null); reload(); } catch (e) { setTrackError(e.message); }
      },
      () => { setTrackError('Your location is blocked or unavailable. Allow location for this site, then try again.'); setTracking(null); },
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [tracking, job.id, job.status, reload]);

  const requested = job.status === 'requested';
  const commission = requested ? Math.round((job.price * data.commission_pct) / 100) : job.commission;
  return (
    <article className="job">
      <header>
        <h3>{job.pickup_town} to {job.dropoff_town}</h3>
        <p className="earn">You earn <strong>{kwacha(job.price - commission)}</strong></p>
      </header>
      <Facts items={[
        ['Cargo', `${reference.cargo.find((c) => c.id === job.cargo_type)?.name}, ${tonnes(job.weight_t)}`], ['Notes', job.description],
        ['Pickup', `${job.pickup_address}, ${day(job.pickup_date)}`], ['Delivery', job.dropoff_address], ['Distance', `${job.distance_km} km`],
        ['Truck', job.plate],
        ['Customer', job.customer_phone ? <>{job.customer_name}, <a href={`tel:${job.customer_phone}`}>{phoneText(job.customer_phone)}</a></> : job.customer_name],
        ['Payment', `${PAY[job.payment_method]}${job.payment_method === 'cash' ? `, collect ${kwacha(job.price)}` : requested ? '' : `. ${PAY_STATUS[job.payment_status]}`}`],
        ['PEZATRUCK commission', kwacha(commission)],
      ]} />
      <div className="actions row">
        {requested && <><button className="button" disabled={busy} onClick={() => act('accept')}>Accept job</button><button className="button quiet" disabled={busy} onClick={() => act('decline')}>Decline</button></>}
        {job.status === 'accepted' && <><button className="button" disabled={busy} onClick={() => act('start')}>Goods loaded, start trip</button><button className="button quiet" disabled={busy} onClick={() => act('decline')}>I can no longer do this job</button></>}
        {job.status === 'in_transit' && (
          <>
            <button className="button" disabled={busy} onClick={() => act('deliver')}>Goods delivered</button>
            {tracking
              ? <button className="button quiet" onClick={() => setTracking(null)}>{tracking === 'gps' ? 'Stop sharing location' : 'Pause demo drive'}</button>
              : <>
                  {'geolocation' in navigator && <button className="button quiet" onClick={() => setTracking('gps')}>Share my live location</button>}
                  {data.demo && job.progress < 1 && <button className="button quiet" onClick={() => setTracking('demo')}>Demo drive</button>}
                </>}
          </>
        )}
        {job.status === 'delivered' && <p>Waiting for the customer to confirm delivery.</p>}
        {!requested && <Link to={`/bookings/${job.id}`}>Open map</Link>}
      </div>
      {job.status === 'in_transit' && <p className="muted">{Math.round(job.progress * 100)}% of the trip done.{tracking === 'gps' && ' Keep this page open while you drive so the customer can follow.'}</p>}
      <ErrorNote>{error ?? trackError}</ErrorNote>
    </article>
  );
}

function AddTruck({ reload, close }) {
  const { reference } = useApp();
  const [f, setF] = useState({ type: 'light', make: '', plate: '', capacity_t: '', town: 'Lusaka' });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const type = reference.types.find((t) => t.id === f.type);
  return (
    <form className="stack panel" onSubmit={(e) => { e.preventDefault(); run(async () => { await post('/driver/trucks', { ...f, capacity_t: parseFloat(f.capacity_t) || 0 }); await reload(); close(); }); }}>
      <TruckArt type={f.type} scale={14} />
      <div className="pair">
        <Field label="Truck type"><select value={f.type} onChange={set('type')}>{reference.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Make and model"><input required placeholder="Isuzu NPR" value={f.make} onChange={set('make')} /></Field>
        <Field label="Number plate"><input required placeholder="BAC 1234" value={f.plate} onChange={set('plate')} /></Field>
        <Field label="Capacity in tonnes" hint={`Up to ${type.max_tonnes} for this type.`}><input required type="number" min="0.1" max={type.max_tonnes} step="any" value={f.capacity_t} onChange={set('capacity_t')} /></Field>
        <Field label="Based in"><select value={f.town} onChange={set('town')}>{Object.keys(reference.towns).sort().map((t) => <option key={t}>{t}</option>)}</select></Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="actions row"><button className="button" disabled={busy}>Register truck</button><button type="button" className="button quiet" onClick={close}>Close</button></div>
    </form>
  );
}

const TRUCK_STATUS = { pending: 'Waiting for PEZATRUCK to check it', rejected: 'Not approved. Contact PEZATRUCK', approved: '' };

export default function Driver() {
  const { user, refreshUser } = useApp();
  const { data, error, reload } = useApi('/driver', 5000);
  const [adding, setAdding] = useState(false);
  const { busy, error: actionError, run } = useAction();
  if (!data) return <div className="page">{error ? <ErrorNote>{error}</ErrorNote> : <p>Loading…</p>}</div>;

  const group = (statuses) => data.jobs.filter((j) => statuses.includes(j.status));
  const active = group(ACTIVE);
  const requests = group(['requested']);
  const past = group(['completed']);
  const showForm = adding || !data.trucks.length;
  return (
    <div className="page split">
      <div className="stack">
        <h1>My jobs</h1>
        <ErrorNote>{error}</ErrorNote>
        {requests.length > 0 && <><h2>New requests</h2>{requests.map((j) => <Job key={j.id} job={j} data={data} reload={reload} />)}</>}
        {active.length > 0 && <><h2>Current jobs</h2>{active.map((j) => <Job key={j.id} job={j} data={data} reload={reload} />)}</>}
        {!requests.length && !active.length && <p>{data.trucks.some((t) => t.status === 'approved' && t.available)
          ? 'No requests right now. New ones appear here as soon as a customer chooses your truck.'
          : 'Requests appear here once you have an approved truck that is available.'}</p>}
        {past.length > 0 && (
          <><h2>Finished trips</h2>
            <ul className="rows">{past.map((j) => (
              <li key={j.id}><Link to={`/bookings/${j.id}`}><span><strong>{j.pickup_town} to {j.dropoff_town}</strong><small>{day(j.pickup_date)}{j.rating ? `, rated ${j.rating} out of 5` : ''}</small></span><b>{kwacha(j.price - j.commission)}</b></Link></li>
            ))}</ul></>
        )}
      </div>
      <aside className="stack">
        <div className="panel">
          <h2>Earnings</h2>
          <p className="big">{kwacha(data.earned.total)}</p>
          <p>From {data.earned.trips} finished {data.earned.trips === 1 ? 'trip' : 'trips'}, after commission.</p>
        </div>
        <div className="stack">
          <h2>My trucks</h2>
          <ErrorNote>{actionError}</ErrorNote>
          {data.trucks.map((t) => (
            <div className="truck-row" key={t.id}>
              <TruckArt type={t.type} scale={7} />
              <div><strong>{t.make}, {t.plate}</strong><small>{tonnes(t.capacity_t)}, now in {t.town}</small>
                {t.status === 'approved'
                  ? <label className="check"><input type="checkbox" disabled={busy} checked={t.available} onChange={(e) => { const available = e.target.checked; run(async () => { await patch(`/driver/trucks/${t.id}`, { available }); await reload(); }); }} /> Available for jobs</label>
                  : <Status value={t.status}>{TRUCK_STATUS[t.status]}</Status>}
              </div>
            </div>
          ))}
          {showForm ? <AddTruck reload={reload} close={() => setAdding(false)} /> : <button className="button quiet" onClick={() => setAdding(true)}>Add a truck</button>}
        </div>
        <div className="panel">
          <h2>Premium</h2>
          {user.premium
            ? <p>Active until {day(user.premium_until)}. You pay {data.settings.premium_commission_pct}% commission instead of {data.settings.commission_pct}%.</p>
            : <><p>Pay {data.settings.premium_commission_pct}% commission instead of {data.settings.commission_pct}%, for {kwacha(data.settings.premium_fee)} a month. Premium does not change your place in search results.</p>
                {data.demo && <><button className="button quiet" disabled={busy} onClick={() => run(async () => { await post('/driver/premium'); await refreshUser(); await reload(); })}>Start premium</button><p className="muted">Test mode: no real money is taken.</p></>}</>}
        </div>
      </aside>
    </div>
  );
}
