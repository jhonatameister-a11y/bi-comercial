import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { CHANNELS, ORIGENS, booking, brl, fmtDate, todayBR, validMonth } from '@/lib/calc';
import { addSale, deleteSale, toggleCancelSale } from '../actions';
import { MonthNav, Shell } from '../ui';

export const dynamic = 'force-dynamic';

export default async function Vendas({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const users = await query('SELECT id, name, role FROM users WHERE active AND role <> \'dev\' ORDER BY sort, id');
  const sales = await query('SELECT * FROM sales WHERE date LIKE $1 ORDER BY date DESC, id DESC', [`${month}-%`]);
  const name = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const live = sales.filter((x) => !x.canceled);
  const total = live.reduce((s, x) => s + Number(x.value), 0);
  const bookingTotal = live.reduce((s, x) => s + booking(x), 0);
  const today = todayBR();
  const defaultCloser = users.find((u) => u.role === 'closer')?.id || user.id;
  const [edit] = sp.edit ? await query('SELECT * FROM sales WHERE id=$1', [Number(sp.edit)]) : [];
  const canEdit = edit && (user.is_admin || edit.created_by === user.id);
  const f = canEdit ? edit : {};
  const money = (v) => (Number(v) ? Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '');

  return (
    <Shell user={user} active="/vendas">
      <div className="head">
        <div>
          <h1>Vendas</h1>
          <div className="sub">Uma linha por venda. Booking = recorrente × meses de contrato · M1 = recorrente + one time.</div>
        </div>
        <MonthNav month={month} path="/vendas" />
      </div>
      {sp.ok && <div className="notice">{sp.ok === 'edit' ? 'Venda atualizada.' : 'Venda registrada.'}</div>}
      {sp.err && <div className="notice err">Preencha cliente, data, canal, ao menos um valor e, se houver recorrente, o contrato (1, 6 ou 12 meses).</div>}

      <form action={addSale} className="card stack" id="form" key={canEdit ? edit.id : 'nova'}>
        <h2>{canEdit ? `Editar venda: ${edit.client}` : 'Nova venda'}</h2>
        {canEdit && <input type="hidden" name="id" value={edit.id} />}
        <div className="fields">
          <label>Cliente<input name="client" required defaultValue={f.client || ''} /></label>
          <label>Recorrente mensal (R$)<input name="recurring" inputMode="decimal" placeholder="8.000,00" defaultValue={money(f.recurring)} /></label>
          <label>One time (R$)<input name="one_time" inputMode="decimal" placeholder="0,00" defaultValue={money(f.one_time)} /></label>
          <label>Contrato
            <select name="months" defaultValue={String(f.months || 12)}>
              <option value="1">1 mês</option><option value="6">6 meses</option>
              <option value="12">12 meses</option>
            </select>
          </label>
          <label>Data da venda<input type="date" name="date" defaultValue={f.date || (today.startsWith(month) ? today : `${month}-01`)} required /></label>
          <label>Reunião realizada em<input type="date" name="rr_date" defaultValue={f.rr_date || ''} title="Usado para medir o ciclo de venda" /></label>
          <label>Origem / canal
            <select name="channel" required defaultValue={f.channel || ''}>
              <option value="" disabled>Escolha…</option>
              {ORIGENS.map((g) => (
                <optgroup key={g} label={g === 'Outbound' ? 'Outbound' : `Inbound · ${g}`}>{CHANNELS.filter((c) => c.origem === g).map((c) => <option key={c.name} value={c.name}>{c.sub}</option>)}</optgroup>
              ))}
            </select>
          </label>
          <label>Pré-venda (quem gerou)
            <select name="sdr_id" defaultValue={f.sdr_id || ''}>
              <option value="">Automático pelo canal</option>
              {users.filter((u) => u.role !== 'closer').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label>Closer
            <select name="closer_id" defaultValue={f.closer_id || defaultCloser}>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        </div>
        <div className="row"><button>{canEdit ? 'Salvar alterações' : 'Registrar venda'}</button>{canEdit && <Link className="btn ghost" href={`/vendas?month=${month}`}>Cancelar</Link>}</div>
      </form>

      <div className="section card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>{live.length} vendas{sales.length > live.length ? ` (+${sales.length - live.length} canceladas)` : ''} · booking {brl(bookingTotal)} · M1 {brl(total)}</h2>
          <a className="btn ghost sm-btn" href={`/api/export?type=vendas&month=${month}`}>Exportar CSV</a>
        </div>
        <div className="tbl">
          <table>
            <thead><tr><th>Data</th><th>Cliente</th><th>Canal</th><th>Pré-venda</th><th>Closer</th><th className="n">Recorrente</th><th className="n">One time</th><th className="n">Contrato</th><th className="n">Booking</th><th className="n">M1</th><th>Reunião</th><th /></tr></thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s.id} className={s.canceled ? 'sale-canceled' : ''}>
                  <td>{s.date.split('-').reverse().join('/')}</td>
                  <td>{s.client}{s.canceled && <span className="tag bad" style={{ marginLeft: 8 }}>cancelada</span>}</td>
                  <td>{s.channel}</td>
                  <td className="muted">{name[s.sdr_id] || '—'}</td>
                  <td className="muted">{name[s.closer_id] || '—'}</td>
                  <td className="n">{brl(Number(s.recurring ?? s.value))}</td>
                  <td className="n">{Number(s.one_time) ? brl(Number(s.one_time)) : '—'}</td>
                  <td className="n">{s.months ? `${s.months} ${s.months === 1 ? 'mês' : 'meses'}` : '—'}</td>
                  <td className="n">{brl(booking(s))}</td>
                  <td className="n">{brl(Number(s.value))}</td>
                  <td className="muted">{fmtDate(s.rr_date)}</td>
                  <td>{(user.is_admin || s.created_by === user.id) && (
                    <div className="row nowrap">
                      <Link className="muted" href={`/vendas?month=${month}&edit=${s.id}#form`}>editar</Link>
                      <form action={toggleCancelSale}><input type="hidden" name="id" value={s.id} /><button className="link">{s.canceled ? 'reativar' : 'cancelar'}</button></form>
                      <form action={deleteSale}><input type="hidden" name="id" value={s.id} /><button className="link">excluir</button></form>
                    </div>
                  )}</td>
                </tr>
              ))}
              {!sales.length && <tr><td colSpan={12} className="muted">Nenhuma venda neste mês.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
