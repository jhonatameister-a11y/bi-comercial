import crypto from 'node:crypto';
import Link from 'next/link';
import { query } from '@/lib/db';
import { resetPassword } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Redefinir({ searchParams }) {
  const sp = await searchParams;
  const token = String(sp.token || '');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const [t] = token
    ? await query(`SELECT u.name, u.email FROM reset_tokens r JOIN users u ON u.id=r.user_id
        WHERE r.token_hash=$1 AND NOT r.used AND r.expires_at > NOW()`, [hash])
    : [];
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand"><img className="v4-logo" src="/logo-v4.png" alt="V4" width="28" height="28" /> CARVALHO &amp; CO</div>
        <h1>Nova senha</h1>
        {!t ? (
          <>
            <div className="notice err">Este link é inválido, já foi usado ou expirou.</div>
            <Link className="btn ghost" href="/login">Ir para o login</Link>
          </>
        ) : (
          <form action={resetPassword} className="stack">
            <p className="sub">{t.name} · login: <strong>{t.email}</strong></p>
            {sp.err && <div className="notice err">A senha precisa ter 6+ caracteres e as duas precisam ser iguais.</div>}
            <input type="hidden" name="token" value={token} />
            <input type="email" name="email" value={t.email} autoComplete="username" readOnly hidden />
            <label>Nova senha<input name="password" type="password" required minLength={6} autoComplete="new-password" /></label>
            <label>Repita a senha<input name="confirm" type="password" required minLength={6} autoComplete="new-password" /></label>
            <button>Salvar e entrar</button>
          </form>
        )}
      </div>
    </div>
  );
}
