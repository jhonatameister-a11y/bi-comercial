import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { ENTRY_FIELDS, validMonth } from '@/lib/calc';
import { resetMonth } from '../actions';
import { MonthNav, Shell } from '../ui';

export const dynamic = 'force-dynamic';

export default async function Historico({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const people = user.is_admin ? await query('SELECT id, name FROM users WHERE active AND role <> \'dev\' ORDER BY sort, id') : [];
  const rows = await query(
    `SELECT e.*, u.name, ub.name AS by_name FROM entries e JOIN users u ON u.id=e.user_id
     LEFT JOIN users ub ON ub.id=e.updated_by WHERE e.date LIKE $1 ORDER BY e.date DESC, u.sort`, [`${month}-%`]);

  return (
    <Shell user={user} active="/historico">
      <div className="head">
        <div>
          <h1>Histórico de lançamentos</h1>
          <div className="sub">Todos os dias lançados no mês{user.is_admin ? ' · clique em editar para corrigir' : ''}.</div>
        </div>
        <div className="toolbar">
          {user.is_admin && <Link className="btn sm-btn" href={`/historico/lote?month=${month}`}>Lançar o mês de uma vez</Link>}
          <a className="btn ghost sm-btn" href={`/api/export?type=lancamentos&month=${month}`}>Exportar CSV</a>
          {user.is_admin && (
            <details className="danger-pop">
              <summary className="btn sm-btn danger">Resetar mês</summary>
              <form action={resetMonth} className="stack card">
                <input type="hidden" name="month" value={month} />
                <strong>Apagar lançamentos do mês</strong>
                <span className="sub">Apaga os lançamentos diários (leads, ligações, reuniões…). Vendas e pipeline não são afetados. Não dá para desfazer.</span>
                <label>De quem
                  <select name="user_id" defaultValue="">
                    <option value="">Todo o time</option>
                    {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </label>
                <label>Digite RESETAR para confirmar<input name="confirm" autoComplete="off" required /></label>
                <button className="danger">Apagar</button>
              </form>
            </details>
          )}
          <MonthNav month={month} path="/historico" />
        </div>
      </div>
      {sp.ok === 'reset' && <div className="notice">Lançamentos do mês apagados.</div>}
      {sp.err === 'confirm' && <div className="notice err">Nada foi apagado: digite RESETAR para confirmar.</div>}
      <div className="card tbl">
        <table>
          <thead>
            <tr><th>Data</th><th>Pessoa</th>{ENTRY_FIELDS.map(([k, l]) => <th key={k} className="n">{l}</th>)}<th>Observação</th><th>Atualizado por</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.user_id}-${r.date}`}>
                <td>{r.date.split('-').reverse().join('/')}</td>
                <td>{r.name}</td>
                {ENTRY_FIELDS.map(([k]) => <td key={k} className="n">{r[k]}</td>)}
                <td className="muted" style={{ whiteSpace: 'normal', minWidth: 160 }}>{r.note || ''}</td>
                <td className="muted">{r.by_name}</td>
                <td>{(user.is_admin || r.user_id === user.id) && <Link className="muted" href={`/lancar?date=${r.date}&user=${r.user_id}`}>editar</Link>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={ENTRY_FIELDS.length + 5} className="muted">Nenhum lançamento neste mês.</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
