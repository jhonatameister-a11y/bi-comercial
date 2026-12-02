'use client';

import { useActionState } from 'react';
import { setup } from '../actions';

export default function SetupForm({ users }) {
  const [state, action, pending] = useActionState(setup, null);
  return (
    <div className="auth">
      <form action={action} className="card stack">
        <div className="brand"><img className="v4-logo" src="/logo-v4.png" alt="V4" width="28" height="28" /> CARVALHO &amp; CO</div>
        <h1>Primeiro acesso</h1>
        <p className="sub">Crie o login do administrador. Depois, cadastre os demais em “Metas &amp; usuários”.</p>
        {state?.error && <div className="notice err">{state.error}</div>}
        <label>Quem é você?
          <select name="user_id">{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </label>
        <label>E-mail<input name="email" type="email" required /></label>
        <label>Senha<input name="password" type="password" required minLength={6} autoComplete="new-password" /></label>
        <button disabled={pending}>Criar acesso</button>
      </form>
    </div>
  );
}
