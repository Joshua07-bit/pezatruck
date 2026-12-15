import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PAY, PAY_STATUS, STATUS, day, kwacha, phoneText, post, time, tonnes, useAction, useApi } from '../api.js';
import { useApp } from '../App.jsx';
import { ErrorNote, Facts, Status } from '../components/ui.jsx';
import RouteMap from '../components/RouteMap.jsx';
import TruckArt from '../components/TruckArt.jsx';

export function BookingList() {
  const { data, error } = useApi('/bookings', 8000);
  return (
    <div className="page">
      <div className="title-row"><h1>My bookings</h1><Link className="button" to="/book">Book a truck</Link></div>
      <ErrorNote>{error}</ErrorNote>
      {data?.length === 0 && <p>You have no bookings yet. Book a truck to see it here.</p>}
      <ul className="rows">
        {data?.map((b) => (
          <li key={b.id}>
            <Link to={`/bookings/${b.id}`}>
              <TruckArt type={b.truck_type} scale={6} />
              <span><strong>{b.pickup_town} to {b.dropoff_town}</strong><small>{day(b.pickup_date)}, {tonnes(b.weight_t)}, {b.ref}</small></span>
              <Status value={b.status}>{STATUS[b.status]}</Status>
              <b>{kwacha(b.price)}</b>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function headline(b) {
  const left = Math.round(b.distance_km * (1 - b.progress));
  return {
    requested: `Waiting for ${b.driver_name} to accept`,
    no_truck: 'No truck has accepted yet',
    accepted: `${b.driver_name} is coming to pick up your goods`,
    in_transit: left < 2 ? `Arriving in ${b.dropoff_town}` : `${left} km from ${b.dropoff_town}`,
    delivered: 'Your goods have arrived',
    completed: 'Delivery complete',
    cancelled: 'Booking cancelled',
  }[b.status];
}

function CustomerActions({ b, done }) {
  const { reference } = useApp();
  const { busy, error, run } = useAction();
  const [cancelling, setCancelling] = useState(false);
  const act = (name, body) => run(async () => { await post(`/bookings/${b.id}/${name}`, body); await done(); });
  const mustPay = b.payment_method !== 'cash' && b.payment_status === 'unpaid' && ['accepted', 'in_transit', 'delivered'].includes(b.status);
  return (
    <div className="actions">
      {mustPay && (
        <>
          <button className="button" disabled={busy} onClick={() => act('pay')}>Pay {kwacha(b.price)} with {PAY[b.payment_method]}</button>
          <p className="muted">{reference.testPayments && 'Test mode: no real money is taken. '}Your payment is held until you confirm delivery.</p>
        </>
      )}
      {b.status === 'delivered' && !mustPay && <button className="button" disabled={busy} onClick={() => act('confirm')}>Confirm I received the goods</button>}
      {b.status === 'requested' && <button className="button quiet" disabled={busy} onClick={() => act('rematch')}>Ask another driver</button>}
      {b.status === 'no_truck' && <button className="button" disabled={busy} onClick={() => act('rematch')}>Search again</button>}
      {['requested', 'no_truck', 'accepted'].includes(b.status) && (cancelling
        ? <div className="confirm"><p>Cancel this booking?{b.payment_status === 'held' && ' Your payment will be refunded.'}</p>
            <button className="button danger" disabled={busy} onClick={() => act('cancel')}>Cancel booking</button>
            <button className="button quiet" onClick={() => setCancelling(false)}>Keep booking</button></div>
        : <button className="link" onClick={() => setCancelling(true)}>Cancel booking</button>)}
      {b.status === 'completed' && !b.rating && (
        <div className="rate"><p>How was the trip with {b.driver_name}?</p>
          {[1, 2, 3, 4, 5].map((n) => <button key={n} disabled={busy} onClick={() => act('rate', { rating: n })} aria-label={`${n} out of 5 stars`}>{n}★</button>)}
        </div>
      )}
      {b.rating && <p>Trip rated {b.rating} out of 5.</p>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export function BookingPage() {
  const { id } = useParams();
  const { user, reference } = useApp();
  const { data: b, error, reload } = useApi(`/bookings/${id}`, 3000);
  if (!b) return <div className="page">{error ? <ErrorNote>{error}</ErrorNote> : <p>Loading…</p>}</div>;
  const cargo = reference.cargo.find((c) => c.id === b.cargo_type)?.name;
  const tel = (p) => p && <a href={`tel:${p}`}>{phoneText(p)}</a>;
  return (
    <div className="page split tracking">
      <div>
        <RouteMap points={b.route} truck={b.truck_lat == null ? null : [b.truck_lat, b.truck_lng]} />
        {b.status === 'in_transit' && (
          <div className="progress" role="progressbar" aria-label="Trip progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(b.progress * 100)}>
            <i style={{ width: `${b.progress * 100}%` }} /></div>
        )}
      </div>
      <div className="stack">
        <div>
          <p className="muted">{b.pickup_town} to {b.dropoff_town}, booking {b.ref}</p>
          <h1 aria-live="polite">{user.role === 'customer' ? headline(b) : STATUS[b.status]}</h1>
        </div>
        <ErrorNote>{error}</ErrorNote>
        {user.role === 'customer' && <CustomerActions b={b} done={reload} />}
        <Facts items={[
          ['Driver', b.driver_name], ['Driver phone', tel(b.driver_phone)],
          ['Truck', b.truck_make && `${b.truck_make}${b.truck_plate ? `, ${b.truck_plate}` : ''}`],
          ...(user.role === 'customer' ? [] : [['Customer', b.customer_name], ['Customer phone', tel(b.customer_phone)]]),
          ['Cargo', `${cargo}, ${tonnes(b.weight_t)}`], ['Notes', b.description],
          ['Pickup', `${b.pickup_address}, ${b.pickup_town}, ${day(b.pickup_date)}`],
          ['Delivery', `${b.dropoff_address}, ${b.dropoff_town}`], ['Distance', `${b.distance_km} km`],
          ['Price', kwacha(b.price)],
          ['Payment', `${PAY[b.payment_method]}. ${b.payment_method === 'cash' && b.payment_status === 'unpaid' ? 'Pay the driver on delivery' : PAY_STATUS[b.payment_status]}`],
        ]} />
        {b.events.length > 0 && (
          <div><h2>Updates</h2>
            <ol className="events">{b.events.toReversed().map((e) => <li key={e.created_at + e.message}><span>{e.message}</span><time>{time(e.created_at)}</time></li>)}</ol></div>
        )}
      </div>
    </div>
  );
}
