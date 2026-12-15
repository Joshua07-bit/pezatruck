import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { post, useAction } from '../api.js';
import { homeFor, useApp } from '../App.jsx';
import { ErrorNote, Field } from '../components/ui.jsx';

export default function Auth({ register = false }) {
  const { user, signIn, reference } = useApp();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const [form, setForm] = useState({ role: params.get('role') === 'driver' ? 'driver' : 'customer', name: '', company: '', phone: '', password: '' });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (user) return <Navigate to={(user.role === 'customer' && state?.from) || homeFor(user)} replace />;

  const submit = (e) => {
    e.preventDefault();
    run(async () => signIn(await post(register ? '/auth/register' : '/auth/login', form)));
  };
  return (
    <div className="page narrow">
      <h1>{register ? 'Create your account' : 'Log in'}</h1>
      <form className="stack" onSubmit={submit}>
        {register && (
          <>
            <fieldset className="choice">
              <legend>What do you want to do?</legend>
              <label><input type="radio" name="role" value="customer" checked={form.role === 'customer'} onChange={set('role')} /> Send goods</label>
              <label><input type="radio" name="role" value="driver" checked={form.role === 'driver'} onChange={set('role')} /> Earn with my truck</label>
            </fieldset>
            <Field label="Full name"><input required autoComplete="name" value={form.name} onChange={set('name')} /></Field>
            <Field label="Company (optional)"><input autoComplete="organization" value={form.company} onChange={set('company')} /></Field>
          </>
        )}
        <Field label="Phone number"><input required type="tel" autoComplete="tel" placeholder="0977 123 456" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="Password" hint={register ? 'At least 8 characters.' : null}>
          <input required type="password" autoComplete={register ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <button className="button" disabled={busy}>{register ? 'Create account' : 'Log in'}</button>
      </form>
      <p>{register
        ? <>Already registered? <Link to="/login" state={state}>Log in</Link></>
        : <>New to PEZATRUCK? <Link to="/register" state={state}>Create an account</Link></>}</p>
      {!register && reference.demo && (
        <div className="demo">
          <p>Demo accounts, for trying the app on your own computer:</p>
          {[['Customer', '0970 000 002'], ['Driver', '0970 000 010'], ['Admin', '0970 000 001']].map(([who, phone]) => (
            <button key={who} type="button" className="button quiet" onClick={() => setForm({ ...form, phone, password: 'demo1234' })}>{who}</button>
          ))}
        </div>
      )}
    </div>
  );
}
