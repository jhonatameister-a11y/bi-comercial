'use client';

import { useActionState } from 'react';
import { login } from '../actions';

export default function Login() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <div className="auth">
      <form action={action} className="card stack">
        <div className="brand"><span className="v4">V4</span> CARVALHO &amp; CO</div>
        <h1>BI Comercial</h1>
        {state?.error && <div className="notice err">{state.error}</div>}
        <label>E-mail<input name="email" type="email" required autoComplete="username" /></label>
        <label>Senha<input name="password" type="password" required autoComplete="current-password" /></label>
        <button disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
