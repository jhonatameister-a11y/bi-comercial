import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { loadMonth, loadPipeline } from '@/lib/data';
import { CHANNELS, ORIGENS, LOST_REASONS, STAGE, STAGES, brl, brlK, dealM1, fmtDate, pctf, todayBR, validMonth } from '@/lib/calc';
import { loseDeal, moveDeal, removeDeal, saveDeal, winDeal } from '../actions';
import { MonthNav, Shell } from '../ui';

export const dynamic = 'force-dynamic';

const OK = { novo: 'Oportunidade criada.', edit: 'Oportunidade atualizada.', ganho: 'Ganho! A venda já foi registrada em “Vendas”.', perdido: 'Oportunidade marcada como perdida.' };
const ERR = { deal: 'Preencha cliente, canal, etapa, previsão de fechamento e ao menos um valor.', motivo: 'Escolha o motivo da perda.', meses: 'Defina o contrato (1, 6 ou 12 meses) antes de marcar como ganho.' };

export default async function Pipeline({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const today = todayBR();
  const [users, pipe, m] = await Promise.all([
    query('SELECT id, name, role FROM users WHERE active AND role <> \'dev\' ORDER BY sort, id'),
    loadPipeline(month),
    loadMonth(month),
  ]);
  const name = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const editId = Number(sp.edit) || null;
  const [edit] = editId ? await query('SELECT * FROM deals WHERE id=$1 AND sale_id IS NULL', [editId]) : [];
  const gap = Math.max(m.teamGoal.faturamento - m.team.faturamento, 0);
  const coverage = gap ? pipe.weighted / gap : null;
  const forecast = m.team.faturamento + pipe.weighted;
  const defaultCloser = users.find((u) => u.role === 'closer')?.id || user.id;
  const f = edit || {};

  return (
    <Shell user={user} active="/pipeline">
      <div className="head">
        <div>
          <h1>Pipeline</h1>
          <div className="sub">Oportunidades depois da reunião realizada. Forecast = valor M1 × probabilidade da etapa, para o que tem previsão de fechar até o fim do mês.</div>
        </div>
        <MonthNav month={month} path="/pipeline" />
      </div>
      {OK[sp.ok] && <div className="notice">{OK[sp.ok]}</div>}
      {ERR[sp.err] && <div className="notice err">{ERR[sp.err]}</div>}

      <div className="grid g-kpi">
        <div className="card kpi">
          <div className="label">Forecast do mês (M1)
            <span className={`tag ${!m.teamGoal.faturamento ? 'neutral' : forecast >= m.teamGoal.faturamento ? 'good' : forecast >= m.teamGoal.faturamento * 0.85 ? 'warn' : 'bad'}`}>{pctf(m.teamGoal.faturamento ? forecast / m.teamGoal.faturamento : null)} da meta</span>
          </div>
          <div className="val">{brlK(forecast)}</div>
          <div className="meta">meta {brlK(m.teamGoal.faturamento)}</div>
          <div className="rows">
            <span>Já faturado</span><span>{brlK(m.team.faturamento)}</span>
            <span>Pipeline ponderado</span><span>{brlK(pipe.weighted)}</span>
            <span>Pipeline bruto no mês</span><span>{brlK(pipe.gross)}</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Cobertura do gap
            <span className={`tag ${coverage == null ? 'good' : coverage >= 3 ? 'good' : coverage >= 1.5 ? 'warn' : 'bad'}`}>{coverage == null ? 'meta batida' : coverage >= 3 ? 'saudável' : coverage >= 1.5 ? 'apertado' : 'insuficiente'}</span>
          </div>
          <div className="val">{coverage == null ? '—' : `${coverage.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x`}</div>
          <div className="meta">pipeline bruto ÷ falta {gap ? `${(pipe.gross / gap).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x` : '—'}</div>
          <div className="rows">
            <span>Falta para a meta</span><span>{brlK(gap)}</span>
            <span>Referência saudável</span><span>3x bruto</span>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Win rate do mês</div>
          <div className="val">{pctf(pipe.winRate)}</div>
          <div className="meta">{pipe.won.length} ganhas · {pipe.lost.length} perdidas</div>
          <div className="rows">
            <span>Abertas</span><span>{pipe.open.length}</span>
            <span>Valor aberto (M1)</span><span>{brlK(pipe.openTotal)}</span>
            <span>Atrasadas</span><span>{pipe.open.filter((d) => d.expected_date && d.expected_date < today).length}</span>
          </div>
        </div>
      </div>

      <form action={saveDeal} className="section card stack" key={edit?.id || 'novo'} id="form">
        <h2>{edit ? `Editar: ${edit.client}` : 'Nova oportunidade'}</h2>
        <input type="hidden" name="back" value={month} />
        {edit && <input type="hidden" name="id" value={edit.id} />}
        <div className="fields">
          <label>Cliente<input name="client" required defaultValue={f.client || ''} /></label>
          <label>Recorrente mensal (R$)<input name="recurring" inputMode="decimal" placeholder="8.000,00" defaultValue={f.recurring ? Number(f.recurring).toLocaleString('pt-BR') : ''} /></label>
          <label>One time (R$)<input name="one_time" inputMode="decimal" placeholder="0,00" defaultValue={Number(f.one_time) ? Number(f.one_time).toLocaleString('pt-BR') : ''} /></label>
          <label>Contrato
            <select name="months" defaultValue={String(f.months || 12)}><option value="1">1 mês</option><option value="6">6 meses</option><option value="12">12 meses</option></select>
          </label>
          <label>Etapa
            <select name="stage" defaultValue={STAGE[f.stage] ? f.stage : 'reuniao'}>
              {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label} ({pctf(s.prob)})</option>)}
            </select>
          </label>
          <label>Reunião realizada em<input type="date" name="rr_date" defaultValue={f.rr_date || today} /></label>
          <label>Previsão de fechamento<input type="date" name="expected_date" required defaultValue={f.expected_date || ''} /></label>
          <label>Origem / canal
            <select name="channel" required defaultValue={f.channel || ''}>
              <option value="" disabled>Escolha…</option>
              {ORIGENS.map((g) => (
                <optgroup key={g} label={g === 'Outbound' ? 'Outbound' : `Inbound · ${g}`}>{CHANNELS.filter((c) => c.origem === g).map((c) => <option key={c.name} value={c.name}>{c.sub}</option>)}</optgroup>
              ))}
            </select>
          </label>
          <label>Pré-venda
            <select name="sdr_id" defaultValue={f.sdr_id || ''}>
              <option value="">Automático pelo canal</option>
              {users.filter((u) => u.role !== 'closer').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label>Closer
            <select name="closer_id" defaultValue={f.closer_id || defaultCloser}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          </label>
          <label style={{ gridColumn: '1 / -1' }}>Observações<input name="notes" maxLength={1000} defaultValue={f.notes || ''} placeholder="Próximo passo, objeções, decisor…" /></label>
        </div>
        <div className="row"><button>{edit ? 'Salvar alterações' : 'Criar oportunidade'}</button>{edit && <Link className="btn ghost" href={`/pipeline?month=${month}`}>Cancelar</Link>}</div>
      </form>

      {STAGES.map((s) => {
        const list = pipe.open.filter((d) => d.stage === s.key);
        const total = list.reduce((a, d) => a + dealM1(d), 0);
        return (
          <div className="section card" key={s.key}>
            <h2>{s.label} <span className="muted" style={{ fontWeight: 400, fontSize: 14 }}>· {list.length} · {brl(total)} M1 · {pctf(s.prob)} de chance</span></h2>
            <div className="tbl">
              <table>
                <thead><tr><th>Cliente</th><th>Canal</th><th>Closer</th><th className="n">M1</th><th className="n">Booking</th><th>Reunião</th><th>Previsão</th><th>Mover</th><th>Ganhou</th><th>Perdeu</th><th /></tr></thead>
                <tbody>
                  {list.map((d) => {
                    const late = d.expected_date && d.expected_date < today;
                    return (
                      <tr key={d.id}>
                        <td title={d.notes || ''}>{d.client}{d.notes && <div className="muted" style={{ fontSize: 12, whiteSpace: 'normal', maxWidth: 260 }}>{d.notes}</div>}</td>
                        <td>{d.channel}</td>
                        <td className="muted">{name[d.closer_id] || '—'}</td>
                        <td className="n">{brl(dealM1(d))}</td>
                        <td className="n">{brl(Number(d.recurring) * (d.months || 0) || dealM1(d))}</td>
                        <td>{fmtDate(d.rr_date)}</td>
                        <td>{late ? <span className="tag bad">{fmtDate(d.expected_date)} atrasada</span> : fmtDate(d.expected_date)}</td>
                        <td>
                          <form action={moveDeal} className="row nowrap">
                            <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={month} />
                            <select name="stage" defaultValue={d.stage} className="sm">{STAGES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                            <button className="ghost sm">ok</button>
                          </form>
                        </td>
                        <td>
                          <form action={winDeal} className="row nowrap">
                            <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={month} />
                            <input type="date" name="date" defaultValue={today} className="sm" />
                            <button className="sm good">ganhou</button>
                          </form>
                        </td>
                        <td>
                          <form action={loseDeal} className="row nowrap">
                            <input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={month} />
                            <select name="reason" defaultValue="" className="sm" required>
                              <option value="" disabled>Motivo…</option>
                              {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
                            </select>
                            <button className="ghost sm">perdeu</button>
                          </form>
                        </td>
                        <td className="row nowrap">
                          <Link className="muted" href={`/pipeline?month=${month}&edit=${d.id}#form`}>editar</Link>
                          {(user.is_admin || d.created_by === user.id) && (
                            <form action={removeDeal}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={month} /><button className="link">excluir</button></form>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!list.length && <tr><td colSpan={11} className="muted">Nada nesta etapa.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      <div className="section grid g-2">
        <div className="card">
          <h2>Motivos de perda no mês</h2>
          <div className="tbl">
            <table>
              <thead><tr><th>Motivo</th><th className="n">Qtde</th><th className="n">%</th><th className="n">M1 perdido</th></tr></thead>
              <tbody>
                {pipe.reasons.map(([r, n]) => (
                  <tr key={r}><td>{r}</td><td className="n">{n}</td><td className="n">{pctf(n / pipe.lost.length)}</td>
                    <td className="n">{brl(pipe.lost.filter((d) => (d.lost_reason || 'Outro') === r).reduce((a, d) => a + dealM1(d), 0))}</td></tr>
                ))}
                {!pipe.reasons.length && <tr><td colSpan={4} className="muted">Nenhuma perda neste mês.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h2>Fechadas no mês</h2>
          <div className="tbl">
            <table>
              <thead><tr><th>Data</th><th>Cliente</th><th>Canal</th><th>Resultado</th><th className="n">M1</th><th /></tr></thead>
              <tbody>
                {pipe.closed.map((d) => (
                  <tr key={d.id}>
                    <td>{fmtDate(d.closed_date)}</td><td>{d.client}</td><td>{d.channel}</td>
                    <td>{d.stage === 'ganho' ? <span className="tag good">ganhou</span> : <span className="tag bad">{d.lost_reason}</span>}</td>
                    <td className="n">{brl(dealM1(d))}</td>
                    <td>{d.stage === 'perdido' && <Link className="muted" href={`/pipeline?month=${month}&edit=${d.id}#form`}>reabrir</Link>}</td>
                  </tr>
                ))}
                {!pipe.closed.length && <tr><td colSpan={6} className="muted">Nada fechado neste mês.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Shell>
  );
}
