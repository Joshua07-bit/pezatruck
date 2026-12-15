import crypto from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { jwtSecret } from './config.js';
import { one } from './db.js';
import { HttpError } from './http.js';

const scrypt = promisify(crypto.scrypt);

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}
export async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), await scrypt(password, salt, 64));
}

/** 0977123456, 260977123456 and +260 977 123 456 all become +260977123456. */
export function normalisePhone(input) {
  const match = input.replace(/[\s()-]/g, '').match(/^(?:\+?260|0)?([79]\d{8})$/);
  return match ? `+260${match[1]}` : null;
}

export const signToken = (user) => jwt.sign({ id: user.id }, jwtSecret, { expiresIn: '7d' });

export const publicUser = (u) => ({
  id: u.id, name: u.name, phone: u.phone, company: u.company, role: u.role,
  discount_pct: u.discount_pct, premium: Boolean(u.premium_until && new Date(u.premium_until) > new Date()),
  premium_until: u.premium_until,
});

/** Fills req.user when a valid token is sent. The account is re-read so suspensions apply at once. */
export async function readUser(req, _res, next) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (token) {
    try {
      const { id } = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      req.user = await one('SELECT * FROM users WHERE id = $1 AND active', [id]);
    } catch (e) {
      if (!(e instanceof jwt.JsonWebTokenError)) throw e;
    }
  }
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) throw new HttpError(401, 'Log in to continue.');
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'Your account cannot do this.');
  next();
};
