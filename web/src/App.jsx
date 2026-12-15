import { createContext, useContext, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, getToken, setToken, useApi } from './api.js';
import Home from './pages/Home.jsx';
import Auth from './pages/Auth.jsx';
import Book from './pages/Book.jsx';
import { BookingList, BookingPage } from './pages/Bookings.jsx';
import Driver from './pages/Driver.jsx';
import Admin from './pages/Admin.jsx';

const AppContext = createContext(null);
/** { user, signIn, signOut, refreshUser, reference } */
export const useApp = () => useContext(AppContext);

export const homeFor = (user) => ({ customer: '/bookings', driver: '/driver', admin: '/admin' })[user.role];

function Only({ role, children }) {
  const { user } = useApp();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (role && user.role !== role) return <Navigate to={homeFor(user)} replace />;
  return children;
}

function Header() {
  const { user, signOut } = useApp();
  const navigate = useNavigate();
  return (
    <header className="top">
      <Link to="/" className="logo"><img src="/logo.webp" alt="PEZATRUCK home" width="800" height="434" /></Link>
      <nav aria-label="Main">
        {(!user || user.role === 'customer') && <NavLink to="/book">Book a truck</NavLink>}
        {user?.role === 'customer' && <NavLink to="/bookings">My bookings</NavLink>}
        {user?.role === 'driver' && <NavLink to="/driver">My jobs</NavLink>}
        {user?.role === 'admin' && <NavLink to="/admin">Dashboard</NavLink>}
        {user
          ? <button className="link" onClick={() => { signOut(); navigate('/'); }}>Log out</button>
          : <NavLink to="/login">Log in</NavLink>}
      </nav>
    </header>
  );
}

export default function App() {
  const [user, setUser] = useState(getToken() ? undefined : null); // undefined while checking
  const { data: reference, error, reload } = useApi('/reference');
  const { pathname } = useLocation();

  const signOut = () => { setToken(null); setUser(null); };
  const signIn = ({ token, user: u }) => { setToken(token); setUser(u); };
  const refreshUser = () => api('/auth/me').then(setUser);

  useEffect(() => {
    if (getToken()) refreshUser().catch(() => setUser(null));
    window.addEventListener('pezatruck-logout', signOut);
    return () => window.removeEventListener('pezatruck-logout', signOut);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // The API can take a few seconds longer to start than the website.
  useEffect(() => {
    if (!error || reference) return undefined;
    const t = setTimeout(reload, 1500);
    return () => clearTimeout(t);
  });

  if (!reference || user === undefined) {
    return <div className="loading" role="status"><img src="/logo.webp" alt="PEZATRUCK" width="800" height="434" />{error ? 'Waiting for the PEZATRUCK server to start…' : 'Loading…'}</div>;
  }
  return (
    <AppContext.Provider value={{ user, signIn, signOut, refreshUser, reference }}>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Auth key="login" />} />
          <Route path="/register" element={<Auth key="register" register />} />
          <Route path="/book" element={<Book />} />
          <Route path="/bookings" element={<Only role="customer"><BookingList /></Only>} />
          <Route path="/bookings/:id" element={<Only><BookingPage /></Only>} />
          <Route path="/driver" element={<Only role="driver"><Driver /></Only>} />
          <Route path="/admin" element={<Only role="admin"><Admin /></Only>} />
          <Route path="*" element={<div className="page"><h1>Page not found</h1><Link to="/">Go to the home page</Link></div>} />
        </Routes>
      </main>
    </AppContext.Provider>
  );
}
