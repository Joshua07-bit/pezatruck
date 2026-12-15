import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { production, seedDemo, serverDir } from './config.js';
import { query } from './db.js';
import { readUser } from './auth.js';
import { HttpError } from './http.js';
import { ROADS, TOWNS } from './roads.js';
import { CARGO } from './pricing.js';
import { testMode } from './payments.js';
import authRoutes from './routes/auth.js';
import bookingRoutes from './routes/bookings.js';
import driverRoutes from './routes/driver.js';
import adminRoutes from './routes/admin.js';

export function createApp() {
  const app = express();
  app.use(helmet({
    contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'https://tile.openstreetmap.org'], 'upgrade-insecure-requests': null } },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, // OpenStreetMap needs a referrer
  }));
  app.use(express.json({ limit: '50kb' }));
  app.use('/api', readUser);

  app.use('/api/auth/login', rateLimit({
    windowMs: 15 * 60e3, limit: production ? 20 : 500, message: { error: 'Too many attempts. Try again in 15 minutes.' },
  }));

  // Everything the website needs to fill its menus.
  app.get('/api/reference', async (_req, res) => res.json({
    towns: TOWNS, roads: ROADS,
    cargo: Object.entries(CARGO).map(([id, c]) => ({ id, ...c })),
    types: await query('SELECT id, name, max_tonnes FROM truck_types ORDER BY sort'),
    testPayments: testMode, demo: seedDemo,
  }));
  app.use('/api/auth', authRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/driver', driverRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', () => { throw new HttpError(404, 'Not found.'); });

  // After `npm run build`, this server also serves the website.
  const dist = path.resolve(serverDir, '../web/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type?.startsWith('entity.')) return res.status(400).json({ error: 'That request could not be read.' });
    if (err.code === '23505') return res.status(409).json({ error: 'Someone else just did that. Refresh and try again.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Try again.' });
  });
  return app;
}
