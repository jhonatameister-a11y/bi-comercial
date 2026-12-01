import { requireUser } from '@/lib/auth';
import { ROLES } from '@/lib/calc';
import { changeOwnPassword } from '../actions';
import { Shell } from '../ui';

export const dynamic = 'force-dynamic';

export default async function Conta({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  return (
    <Shell user={user} active="/conta">
      <h1>Minha conta</h1>
      <p className="sub">{user.name} · {ROLES[user.role]} · {user.email}</p>
      {sp.ok && <div className="notice">Senha alterada.</div>}
      {sp.err && <div className="notice err">A senha precisa ter 6+ caracteres.</div>}
      <form action={changeOwnPassword} className="card stack" style={{ maxWidth: 380, marginTop: 16 }}>
        <label>Nova senha<input name="password" type="password" required minLength={6} autoComplete="new-password" /></label>
        <div><button>Alterar senha</button></div>
      </form>
    </Shell>
  );
}
