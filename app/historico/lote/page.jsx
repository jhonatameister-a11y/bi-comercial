import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { query } from '@/lib/db';
import { ENTRY_FIELDS, businessDays, fmtDate, validMonth } from '@/lib/calc';
import { saveBulk } from '../../actions';
import { MonthNav, Shell } from '../../ui';

export const dynamic = 'force-dynamic';

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export default async function Lote({ searchParams }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const users = await query('SELECT id, name FROM users WHERE active AND role <> \'dev\' ORDER BY sort, id');
  const userId = Number(sp.user) || users[0]?.id;
  const target = users.find((u) => u.id === userId);
  const rows = await query('SELECT * FROM entries WHERE user_id=$1 AND date LIKE $2', [userId, `${month}-%`]);
  const byDate = Object.fromEntries(rows.map((r) => [r.date, r]));
  // Dias úteis + qualquer outro dia que já tenha lançamento (ex.: sábado trabalhado).
  const days = [...new Set([...businessDays(month), ...rows.map((r) => r.date)])].sort();

  return (
    <Shell user={user} active="/historico">
      <div className="head">
        <div>
          <h1>Lançar o mês de uma vez</h1>
          <div className="sub">Preencha a grade de dias úteis da pessoa e salve tudo junto. Linha vazia = dia sem lançamento (apaga se existia).</div>
        </div>
        <MonthNav month={month} path={`/historico/lote`} />
      </div>
      {sp.ok != null && <div className="notice">{sp.ok} dias de {target?.name} salvos.</div>}

      <form method="get" className="card row" style={{ marginBottom: 12 }}>
        <input type="hidden" name="month" value={month} />
        <label style={{ flex: '1 1 200px' }}>Pessoa
          <select name="user" defaultValue={userId}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
        </label>
        <button className="ghost" style={{ alignSelf: 'end' }}>Abrir</button>
        <Link className="btn ghost" style={{ alignSelf: 'end' }} href={`/historico?month=${month}`}>Voltar ao histórico</Link>
      </form>

      <form action={saveBulk} className="card stack" key={`${userId}-${month}`}>
        <input type="hidden" name="month" value={month} />
        <input type="hidden" name="user_id" value={userId} />
        <h2>{target?.name} · {days.length} dias</h2>
        <div className="tbl">
          <table className="grid-input">
            <thead><tr><th>Dia</th>{ENTRY_FIELDS.map(([k, l]) => <th key={k} className="n">{l}</th>)}</tr></thead>
            <tbody>
              {days.map((d) => {
                const e = byDate[d];
                return (
                  <tr key={d}>
                    <td><input type="hidden" name="day" value={d} />{fmtDate(d).slice(0, 5)} <span className="muted">{WD[new Date(Date.parse(d)).getUTCDay()]}</span></td>
                    {ENTRY_FIELDS.map(([k]) => (
                      <td key={k} className="n"><input type="number" min="0" inputMode="numeric" name={`${d}_${k}`} defaultValue={e ? e[k] : ''} aria-label={`${k} ${d}`} /></td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div><button>Salvar o mês de {target?.name}</button></div>
      </form>
    </Shell>
  );
}
