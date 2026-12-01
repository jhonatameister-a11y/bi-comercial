import { requireAdmin } from '@/lib/auth';
import { query } from '@/lib/db';
import { activeUsers } from '@/lib/data';
import { CHANNELS, GOAL_METRICS, ROLES, validMonth } from '@/lib/calc';
import { copyGoals, saveGoals, saveUser } from '../actions';
import { MonthNav, Shell } from '../ui';

export const dynamic = 'force-dynamic';

const ERRORS = { usuario: 'Informe nome e função.', email: 'Este e-mail já está em uso.', senha: 'A senha precisa ter 6+ caracteres.' };

export default async function Admin({ searchParams }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const users = await activeUsers();
  const goalRows = await query('SELECT user_id, metric, value FROM goals WHERE month=$1', [month]);
  const [team] = await query('SELECT * FROM team_goals WHERE month=$1', [month]);
  const goals = {};
  for (const g of goalRows) (goals[g.user_id] ||= {})[g.metric] = Number(g.value);
  const active = users.filter((u) => u.active);

  return (
    <Shell user={user} active="/admin">
      <div className="head">
        <div><h1>Metas &amp; usuários</h1><div className="sub">Somente gerentes/administradores.</div></div>
        <MonthNav month={month} path="/admin" />
      </div>
      {sp.ok === 'usuario' && <div className="notice">Usuário {sp.who} salvo{sp.pw ? ' com a nova senha' : ' (senha não alterada)'}.</div>}
      {sp.ok && sp.ok !== 'usuario' && <div className="notice">Salvo.</div>}
      {sp.err && <div className="notice err">{sp.who ? `${sp.who}: ` : ''}{ERRORS[sp.err]} Nada foi salvo.</div>}

      <form action={saveGoals} className="card stack">
        <input type="hidden" name="month" value={month} />
        <h2>Metas do time</h2>
        <div className="fields">
          <label>Faturamento M1 (R$)<input name="team_faturamento" inputMode="decimal" defaultValue={team?.faturamento ?? ''} /></label>
          <label>Vendas<input name="team_vendas" type="number" min="0" defaultValue={team?.vendas ?? ''} /></label>
          <label>No-show máximo (%)<input name="team_noshow" inputMode="decimal" defaultValue={team?.noshow_max ?? 15} /></label>
        </div>
        <p className="sub">Ticket médio da meta = faturamento ÷ vendas. Leads, ligações, reuniões etc. do time = soma das metas individuais.</p>

        <h2 style={{ marginTop: 10 }}>Metas individuais</h2>
        <div className="tbl">
          <table>
            <thead><tr><th>Métrica</th>{active.map((u) => <th key={u.id}>{u.name}</th>)}</tr></thead>
            <tbody>
              {GOAL_METRICS.map(([m, label]) => (
                <tr key={m}>
                  <td>{label}</td>
                  {active.map((u) => (
                    <td key={u.id}><input name={`g_${u.id}_${m}`} inputMode="decimal" defaultValue={goals[u.id]?.[m] ?? ''} style={{ width: 110 }} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="sub">Vendas e faturamento de pré-vendas contam as vendas em que a pessoa aparece como pré-venda. Deixe vazio para não ter meta.</p>
        <div className="row">
          <button>Salvar metas de {month.split('-').reverse().join('/')}</button>
        </div>
      </form>
      <form action={copyGoals} className="row" style={{ marginTop: 8 }}>
        <input type="hidden" name="month" value={month} />
        <button className="ghost">Copiar metas do mês anterior (só preenche o que está vazio)</button>
      </form>

      <div className="section" id="usuarios">
        <h2>Usuários</h2>
        <div className="grid g-2">
          {[...users, null].map((u) => (
            <form action={saveUser} className="card stack" key={u?.id ?? 'novo'} autoComplete="off">
              {u && <input type="hidden" name="id" value={u.id} />}
              <strong>{u ? u.name : 'Novo usuário'} {u && (u.has_pass && u.email ? <span className="tag good">login: {u.email}</span> : <span className="tag warn">sem acesso ainda</span>)}</strong>
              <div className="fields">
                <label>Nome<input name="name" defaultValue={u?.name} required /></label>
                <label>E-mail (login)<input name="email" type="email" defaultValue={u?.email || ''} autoComplete="off" data-1p-ignore data-lpignore="true" /></label>
                <label>Função
                  <select name="role" defaultValue={u?.role || 'sdr'}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                </label>
                <label>{u?.has_pass ? 'Nova senha (opcional)' : 'Senha'}<input name="password" type="text" autoComplete="off" data-1p-ignore data-lpignore="true" placeholder="mín. 6 caracteres" style={{ WebkitTextSecurity: 'disc' }} /></label>
              </div>
              <div className="row">
                <span className="muted" style={{ fontSize: 13 }}>Canais:</span>
                {CHANNELS.map((c) => (
                  <label key={c.name} className="check"><input type="checkbox" name="channels" value={c.name} defaultChecked={u?.channels.split(',').includes(c.name)} />{c.name}</label>
                ))}
              </div>
              <div className="row">
                <label className="check"><input type="checkbox" name="is_admin" defaultChecked={u?.is_admin} />Administrador</label>
                <label className="check"><input type="checkbox" name="active" defaultChecked={u ? u.active : true} />Ativo</label>
                <button className="ghost" style={{ marginLeft: 'auto' }}>{u ? 'Salvar' : 'Criar'}</button>
              </div>
            </form>
          ))}
        </div>
      </div>
    </Shell>
  );
}
