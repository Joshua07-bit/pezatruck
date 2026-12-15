import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'pezatruck-token';
export const getToken = () => localStorage.getItem(KEY);
export const setToken = (t) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach PEZATRUCK. Check your internet connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && token) window.dispatchEvent(new Event('pezatruck-logout'));
  if (!res.ok || data === null) throw new Error(data?.error ?? 'Cannot reach the PEZATRUCK server. Try again in a moment.');
  return data;
}
export const post = (path, body = {}) => api(path, { method: 'POST', body });
export const patch = (path, body) => api(path, { method: 'PATCH', body });

/** Load data, and refresh it every `every` milliseconds so both sides see changes. */
export function useApi(path, every = 0) {
  const [state, setState] = useState({ data: null, error: null });
  const latest = useRef(0);
  const load = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const data = await api(path);
      if (turn === latest.current) setState({ data, error: null });
    } catch (e) {
      if (turn === latest.current) setState((s) => ({ ...s, error: e.message }));
    }
  }, [path]);
  useEffect(() => {
    load();
    const timer = every && setInterval(() => document.visibilityState === 'visible' && load(), every);
    return () => { clearInterval(timer); latest.current++; };
  }, [load, every]);
  return { ...state, reload: load };
}

/** Runs a button's work: blocks double clicks and keeps the error to show beside it. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return { busy, error, run };
}

export const kwacha = (n) => `K${Number(n).toLocaleString('en-ZM')}`;
export const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const time = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const phoneText = (p) => p?.replace(/^\+260(\d{3})(\d{3})(\d{3})$/, '0$1 $2 $3');
export const tonnes = (t) => `${t} ${t === 1 ? 'tonne' : 'tonnes'}`;

export const STATUS = {
  requested: 'Waiting for driver', no_truck: 'No truck found', accepted: 'Driver accepted', in_transit: 'On the road',
  delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled',
};
export const PAY = { mtn: 'MTN MoMo', airtel: 'Airtel Money', zamtel: 'Zamtel Money', card: 'Bank card', cash: 'Cash on delivery' };
export const PAY_STATUS = { unpaid: 'Not paid', held: 'Paid, held until delivery', released: 'Paid to driver', refunded: 'Refunded' };
