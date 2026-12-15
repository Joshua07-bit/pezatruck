import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PAY, kwacha, post, tonnes, useAction } from '../api.js';
import { useApp } from '../App.jsx';
import { ErrorNote, Field } from '../components/ui.jsx';
import RouteMap from '../components/RouteMap.jsx';
import TruckArt from '../components/TruckArt.jsx';

const DRAFT = 'pezatruck-draft'; // keeps the form while a visitor logs in
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); };

export default function Book() {
  const { reference, user } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const towns = Object.keys(reference.towns).sort();
  const spot = (town) => ({ town, lat: reference.towns[town][0], lng: reference.towns[town][1], address: '' });

  const [form, setForm] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DRAFT));
      sessionStorage.removeItem(DRAFT);
      if (saved && user) return saved;
    } catch { /* start fresh */ }
    const town = (k, fallback) => (reference.towns[params.get(k)] ? params.get(k) : fallback);
    const cargo = params.get('cargo');
    return {
      pickup: spot(town('from', 'Lusaka')), dropoff: spot(town('to', 'Kitwe')),
      cargo_type: reference.cargo.some((c) => c.id === cargo) ? cargo : 'household',
      weight: params.get('tonnes') || '1', description: '', pickup_date: today(), payment_method: 'mtn',
      truck_type: null, truck_id: null,
    };
  });
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const { busy, error, run } = useAction();

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setPlace = (which, change) => setForm((f) => ({ ...f, [which]: { ...f[which], ...change } }));

  const trip = {
    pickup: { lat: form.pickup.lat, lng: form.pickup.lng }, dropoff: { lat: form.dropoff.lat, lng: form.dropoff.lng },
    cargo_type: form.cargo_type, weight_t: parseFloat(form.weight) || 0,
  };
  const tripKey = JSON.stringify(trip);
  const loadQuote = async (isCurrent = () => true) => {
    try {
      const q = await post('/bookings/quote', JSON.parse(tripKey));
      if (isCurrent()) { setQuote(q); setQuoteError(null); }
    } catch (e) { if (isCurrent()) { setQuote(null); setQuoteError(e.message); } }
  };
  useEffect(() => {
    let current = true;
    const t = setTimeout(() => loadQuote(() => current), 250);
    return () => { current = false; clearTimeout(t); };
  }, [tripKey, user?.id]);

  const option = quote?.options.find((o) => o.type === form.truck_type) ?? quote?.options.find((o) => o.trucks.length);
  const truck = option?.trucks.find((t) => t.id === form.truck_id) ?? option?.trucks[0];

  const book = (e) => {
    e.preventDefault();
    run(async () => {
      if (!user) {
        sessionStorage.setItem(DRAFT, JSON.stringify({ ...form, truck_type: option.type, truck_id: truck.id }));
        navigate('/login', { state: { from: '/book' } });
        return;
      }
      const place = (p) => ({ lat: p.lat, lng: p.lng, address: p.address });
      try {
        const b = await post('/bookings', {
          ...trip, pickup: place(form.pickup), dropoff: place(form.dropoff), description: form.description,
          pickup_date: form.pickup_date, payment_method: form.payment_method, truck_type: option.type, truck_id: truck.id,
        });
        navigate(`/bookings/${b.id}`);
      } catch (err) { loadQuote(); throw err; }
    });
  };

  const placeFields = (which, label, hint) => (
    <div className="pair">
      <Field label={`${label} town`}>
        <select value={form[which].town} onChange={(e) => setPlace(which, { ...spot(e.target.value), address: form[which].address })}>
          {towns.map((t) => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field label={`${label} address`}><input required maxLength={200} placeholder={hint} value={form[which].address} onChange={(e) => setPlace(which, { address: e.target.value })} /></Field>
    </div>
  );

  if (user && user.role !== 'customer') {
    return <div className="page"><h1>Book a truck</h1><p>Bookings are made from a customer account. Log out and log in with one to continue.</p></div>;
  }
  return (
    <form className="page split" onSubmit={book}>
      <div className="stack">
        <h1>Book a truck</h1>
        {placeFields('pickup', 'Pickup', 'Plot, street or landmark')}
        {placeFields('dropoff', 'Delivery', 'Plot, street or landmark')}
        <div className="pair">
          <Field label="Cargo">
            <select value={form.cargo_type} onChange={set('cargo_type')}>{reference.cargo.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </Field>
          <Field label="Weight in tonnes" hint="1,000 kg is 1 tonne.">
            <input required type="number" inputMode="decimal" min="0.01" max="45" step="any" value={form.weight} onChange={set('weight')} />
          </Field>
        </div>
        <Field label="Notes for the driver (optional)"><textarea rows="2" maxLength={500} placeholder="For example: 60 bags of cement, two people to help load" value={form.description} onChange={set('description')} /></Field>
        <div className="pair">
          <Field label="Pickup date"><input required type="date" min={today()} value={form.pickup_date} onChange={set('pickup_date')} /></Field>
          <Field label="Pay with">
            <select value={form.payment_method} onChange={set('payment_method')}>{Object.entries(PAY).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          </Field>
        </div>

        <h2>Choose a truck</h2>
        <ErrorNote>{quoteError}</ErrorNote>
        {quote && !quote.options.length && <p>No single truck carries {tonnes(trip.weight_t)} of this cargo. Split the load into smaller bookings.</p>}
        <div className="options">
          {quote?.options.map((o) => {
            const open = o === option;
            return (
              <div key={o.type} className={`option${open ? ' open' : ''}`}>
                <button type="button" className="option-head" aria-pressed={open} disabled={!o.trucks.length} onClick={() => setForm({ ...form, truck_type: o.type, truck_id: null })}>
                  <TruckArt type={o.type} scale={7} />
                  <span><strong>{o.name}</strong><small>{o.trucks.length ? `Up to ${o.max_tonnes} tonnes` : 'None free right now'}</small></span>
                  <b>{kwacha(o.price.total)}</b>
                </button>
                {open && (
                  <fieldset className="trucks">
                    <legend>Best matches for your load</legend>
                    {o.trucks.map((t) => (
                      <label key={t.id}>
                        <input type="radio" name="truck" checked={t.id === truck.id} onChange={() => setForm({ ...form, truck_type: o.type, truck_id: t.id })} />
                        <span><strong>{t.driver}</strong>, {t.make}, carries {tonnes(t.capacity_t)}<small>{t.reasons.join('. ')}.</small></span>
                        <span className="match">{t.score}<small>/100</small></span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <aside className="summary">
        {quote && <RouteMap points={quote.points} onMove={(which, [lat, lng]) => setPlace(which, { lat, lng })} label="Trip map. Drag the pins to the exact places." />}
        <p className="muted">Drag the pins to the exact pickup and delivery places.</p>
        {quote && (
          <p>About {quote.km} km and {quote.hours} {quote.hours === 1 ? 'hour' : 'hours'} of driving{quote.via.length ? `, through ${quote.via.join(', ')}` : ''}.</p>
        )}
        {option && (
          <dl className="price">
            <div><dt>Base fee</dt><dd>{kwacha(option.price.base)}</dd></div>
            <div><dt>Distance and load</dt><dd>{kwacha(option.price.distance)}</dd></div>
            {option.price.discount > 0 && <div><dt>Company discount</dt><dd>−{kwacha(option.price.discount)}</dd></div>}
            <div className="total"><dt>Total</dt><dd>{kwacha(option.price.total)}</dd></div>
          </dl>
        )}
        <ErrorNote>{error}</ErrorNote>
        <button className="button wide" disabled={busy || !truck}>{user ? 'Book this truck' : 'Log in to book this truck'}</button>
        <p className="muted">You pay after a driver accepts.</p>
      </aside>
    </form>
  );
}
