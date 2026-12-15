// TEST MODE: no money moves. Every charge "succeeds" so the whole flow can be tried.
//
// To go live, sign up with a payment provider that covers MTN, Airtel and Zamtel
// mobile money in Zambia, and replace the bodies below with calls to its API.
// Real mobile money is confirmed later by a webhook, so mark a booking 'held'
// only when that webhook arrives, never when the customer presses Pay.
export const testMode = true;

function guard() {
  if (process.env.NODE_ENV === 'production') throw new Error('Connect a real payment provider in server/src/payments.js first.');
}
export async function charge({ ref, amount, method }) { guard(); return { ok: true, id: `TEST-${ref}`, amount, method }; }
export async function payOut({ ref, amount }) { guard(); return { ok: true, id: `TEST-OUT-${ref}`, amount }; }
export async function refund({ ref, amount }) { guard(); return { ok: true, id: `TEST-REF-${ref}`, amount }; }
