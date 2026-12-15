import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { kwacha, post } from '../api.js';
import { useApp } from '../App.jsx';
import TruckArt, { metres } from '../components/TruckArt.jsx';

const USES = {
  pickup: 'A fridge, a few beds, market stock', light: 'A two-bedroom house move, shop deliveries',
  medium: 'Cement, maize, wholesale stock', reefer: 'Meat, fish, dairy, vegetables',
  tipper: 'Sand, stone, ore', flatbed: 'Steel, timber, fertiliser, containers', lowbed: 'Excavators and mining equipment',
};

export default function Home() {
  const { reference, user } = useApp();
  const navigate = useNavigate();
  const towns = Object.keys(reference.towns).sort();
  const [trip, setTrip] = useState({ from: 'Lusaka', to: 'Kitwe', cargo: 'building', tonnes: '3' });
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setTrip({ ...trip, [k]: e.target.value });

  useEffect(() => {
    let current = true;
    const t = setTimeout(async () => {
      const spot = (town) => ({ lat: reference.towns[town][0], lng: reference.towns[town][1] });
      try {
        const q = await post('/bookings/quote', { pickup: spot(trip.from), dropoff: spot(trip.to), cargo_type: trip.cargo, weight_t: parseFloat(trip.tonnes) || 0 });
        if (current) { setQuote(q); setError(null); }
      } catch (e) { if (current) { setQuote(null); setError(e.message); } }
    }, 200);
    return () => { current = false; clearTimeout(t); };
  }, [trip, reference]);

  const best = quote?.options[0];
  const go = (e) => { e.preventDefault(); navigate(`/book?${new URLSearchParams(trip)}`); };
  const canBook = !user || user.role === 'customer';

  return (
    <>
      <section className="hero">
        <form className="board" onSubmit={go}>
          <h1>Where is your load going?</h1>
          <div className="board-row">
            <label htmlFor="from">From</label>
            <select id="from" value={trip.from} onChange={set('from')}>{towns.map((t) => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="board-row">
            <label htmlFor="to">To</label>
            <select id="to" value={trip.to} onChange={set('to')}>{towns.map((t) => <option key={t}>{t}</option>)}</select>
            <output className="board-km">{quote ? quote.km : '–'}<small> km</small></output>
          </div>
          <div className="board-load">
            <label>Carrying
              <select value={trip.cargo} onChange={set('cargo')}>{reference.cargo.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </label>
            <label>Tonnes
              <input type="number" inputMode="decimal" min="0.1" max="45" step="any" value={trip.tonnes} onChange={set('tonnes')} />
            </label>
            {canBook && <button className="go">See trucks and prices</button>}
          </div>
          <p className="board-price" aria-live="polite">
            {error ?? (best ? <>About <strong>{kwacha(best.price.total)}</strong> with a {best.name.toLowerCase()}</>
              : quote ? 'No single truck carries that much of this cargo. Split the load into smaller bookings.' : 'Working out the price…')}
          </p>
        </form>
        <div className="posts" aria-hidden="true"><i /><i /></div>
        <div className="road" aria-hidden="true">{best && <div className="drive" key={best.type}><TruckArt type={best.type} scale={22} /></div>}</div>
      </section>

      <section className="band">
        <h2>From booking to delivery</h2>
        <ol className="steps">
          <li><h3>Say what you are moving</h3><p>Pick the towns, the cargo and the weight. The price for each suitable truck shows straight away.</p></li>
          <li><h3>Choose a truck</h3><p>Trucks are ranked by how close they are, how well they fit your load and how past customers rated the driver.</p></li>
          <li><h3>Follow it on the map</h3><p>Once the goods are loaded you see where the truck is and how far it still has to go.</p></li>
          <li><h3>Confirm delivery</h3><p>Mobile money and card payments are held until you say the goods arrived.</p></li>
        </ol>
      </section>

      <section className="band fleet">
        <h2>Seven kinds of truck, drawn to scale</h2>
        <ul>
          {reference.types.map((t) => (
            <li key={t.id}>
              <TruckArt type={t.id} scale={30} />
              <div><h3>{t.name}</h3><p>Up to {t.max_tonnes} tonnes, about {metres(t.id)} m long. {USES[t.id]}.</p></div>
            </li>
          ))}
        </ul>
      </section>

      {!user && (
        <section className="owners">
          <div>
            <h2>Own a truck? Stop driving back empty.</h2>
            <p>Register your truck, choose the jobs you want and see what you will earn before you accept.</p>
            <Link className="button" to="/register?role=driver">Register your truck</Link>
          </div>
        </section>
      )}
      <footer>PEZATRUCK connects people who need goods moved with truck owners across Zambia.</footer>
    </>
  );
}
