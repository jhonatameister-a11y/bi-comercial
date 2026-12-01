import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import crypto from 'node:crypto';
import { query } from './db';

// Sem SESSION_SECRET, deriva a chave da URL do banco (secreta e estável por ambiente).
const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const SECRET = process.env.SESSION_SECRET
  || (DB_URL ? crypto.createHash('sha256').update(`bi-session:${DB_URL}`).digest('hex') : 'dev-secret-local');
const COOKIE = 'bi_session';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}

export function checkPassword(pw, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('hex');

export async function startSession(userId) {
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  const v = `${userId}.${exp}`;
  (await cookies()).set(COOKIE, `${v}.${sign(v)}`, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 30 * 24 * 3600,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser() {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, sig] = raw.split('.');
  const v = `${id}.${exp}`;
  if (!sig || sig.length !== 64 || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(v)))) return null;
  if (Number(exp) < Date.now()) return null;
  const [u] = await query('SELECT id, name, email, role, is_admin FROM users WHERE id=$1 AND active', [Number(id)]);
  return u || null;
}

export async function requireUser() {
  const u = await currentUser();
  if (!u) {
    const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM users WHERE pass IS NOT NULL');
    redirect(n === 0 ? '/setup' : '/login');
  }
  return u;
}

export async function requireAdmin() {
  const u = await requireUser();
  if (!u.is_admin) redirect('/');
  return u;
}
