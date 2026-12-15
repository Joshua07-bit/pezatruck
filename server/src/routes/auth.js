import { Router } from 'express';
import { z } from 'zod';
import { one } from '../db.js';
import { checkPassword, hashPassword, normalisePhone, publicUser, requireRole, signToken } from '../auth.js';
import { HttpError, parse } from '../http.js';

const router = Router();

const phone = z.string('Enter your phone number.').transform((v, ctx) => {
  const ok = normalisePhone(v);
  if (!ok) ctx.addIssue({ code: 'custom', message: 'Enter a Zambian mobile number, for example 0977 123 456.' });
  return ok;
});

const Register = z.object({
  name: z.string('Enter your name.').trim().min(2, 'Enter your full name.').max(80, 'Use a shorter name.'),
  phone,
  password: z.string('Choose a password.').min(8, 'Use at least 8 characters for your password.').max(200, 'Use a shorter password.'),
  company: z.string().trim().max(100, 'Use a shorter company name.').optional(),
  role: z.enum(['customer', 'driver'], 'Choose customer or truck owner.'), // admins are never self-registered
});

router.post('/register', async (req, res) => {
  const d = parse(Register, req.body);
  const user = await one(
    `INSERT INTO users (name, phone, password_hash, company, role) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (phone) DO NOTHING RETURNING *`,
    [d.name, d.phone, await hashPassword(d.password), d.company || null, d.role],
  );
  if (!user) throw new HttpError(409, 'That phone number already has an account. Log in instead.');
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const d = parse(z.object({ phone, password: z.string('Enter your password.').max(200, 'Wrong phone number or password.') }), req.body);
  const user = await one('SELECT * FROM users WHERE phone = $1', [d.phone]);
  if (!user || !(await checkPassword(d.password, user.password_hash))) throw new HttpError(401, 'Wrong phone number or password.');
  if (!user.active) throw new HttpError(403, 'This account is suspended. Contact PEZATRUCK support.');
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get('/me', requireRole('customer', 'driver', 'admin'), (req, res) => res.json(publicUser(req.user)));

export default router;
