import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { cycleStats, loadMonth, loadPipeline, noshowRate } from '@/lib/data';
import { CHANNELS, GOAL_METRICS, ROLES, addDays, booking, brl, brlK, calendar, fmtDate, num, pace, pctf, prevBusinessDay, todayBR, validMonth, weekOf } from '@/lib/calc';
import { Kpi, MonthNav, Shell, status } from './ui';

export const dynamic = 'force-dynamic';

const fmtFor = (m) => (m === 'faturamento' ? brlK : (v) => num(v, v < 10 && v % 1 ? 1 : 0));

const Prog = ({ v, goal }) => {
  if (!goal) return <div className="cr-pg" />;
  const f = Math.min(v / goal, 1);
  return <div className="cr-pg"><span>{pctf(v / goal)} feito</span><span>{pctf(1 - f)} falta</span></div>;
};

export default async function Dashboard({ searchParams }) {
  const user = await requireUser();
  const month = validMonth((await searchParams).month);
  const cal = calendar(month);
  const today = todayBR();
  const isCurrent = today.startsWith(month);
  const since = addDays(month < today.slice(0, 7) ? `${month}-28` : today, -120);
  const lastBD = prevBusinessDay(today);
  const [d, pipe, cycleSales, monthDeals, launched] = await Promise.all([
    loadMonth(month),
    loadPipeline(month),
    // Ciclo de venda: janela móvel de ~4 meses para a média não oscilar com poucas vendas.
    query('SELECT date, rr_date, channel FROM sales WHERE rr_date IS NOT NULL AND date >= $1 AND date <= $2', [since, `${month}-31`]),
    query('SELECT channel, stage FROM deals WHERE rr_date LIKE $1', [`${month}-%`]),
    query('SELECT user_id FROM entries WHERE date=$1', [lastBD]),
  ]);
  const { team, teamGoal } = d;
  const cycle = cycleStats(cycleSales);
  const lastDay = cal.days[cal.days.length - 1];
  const cutoff = cycle.avg != null && lastDay ? addDays(lastDay, -Math.round(cycle.avg)) : null;
  const forecast = team.faturamento + pipe.weighted;
  const gap = Math.max(teamGoal.faturamento - team.faturamento, 0);
  // Quem não lançou o último dia útil (só faz sentido olhando o mês corrente).
  const missing = isCurrent && lastBD.startsWith(month) ? d.users.filter((u) => !launched.some((l) => l.user_id === u.id)) : [];
  const week = isCurrent ? weekOf(month, today) : null;

  const fat = pace(teamGoal.faturamento, team.faturamento, cal);
  const vendas = pace(teamGoal.vendas, team.vendas, cal);
  const book = pace(teamGoal.faturamento, team.booking, cal);
  const rm = pace(teamGoal.rm, team.rm, cal);
  const rr = pace(teamGoal.rr, team.rr, cal);
  const ticketGoal = teamGoal.vendas ? teamGoal.faturamento / teamGoal.vendas : 0;
  const ticket = team.vendas ? team.faturamento / team.vendas : 0;
  const ticketProj = vendas.projection ? fat.projection / vendas.projection : 0;
  const ns = noshowRate(team);
  // Conversão do closer = vendas ÷ reuniões realizadas.
  const conv = team.rr ? team.vendas / team.rr : null;
  const convGoal = teamGoal.rr ? teamGoal.vendas / teamGoal.rr : null;
  const nsMax = teamGoal.noshow_max / 100;
  const connRate = team.ligacoes ? team.conexoes / team.ligacoes : null;

  // Ranking: média do % do pace ideal nas metas de cada pessoa.
  const people = d.users.map((u) => {
    const g = d.goals[u.id] || {};
    const r = d.byUser[u.id];
    // Pré-venda (todo mundo que não é closer) sempre mostra ligações realizadas e "Leads abertos".
    const pre = u.role !== 'closer';
    const metrics = GOAL_METRICS.filter(([m]) => g[m] || (pre && m === 'ligacoes') || (m === 'vendas' && ['closer', 'gerente'].includes(u.role)))
      .map(([m, label]) => ({ m, label: pre && m === 'leads' ? 'Leads abertos' : pre && m === 'ligacoes' ? 'Ligações realizadas' : label, p: pace(g[m] || 0, r[m], cal) }));
    const scored = metrics.filter((x) => x.p.pacePct != null);
    const score = scored.length ? scored.reduce((s, x) => s + Math.min(x.p.pacePct, 2), 0) / scored.length : null;
    return { u, r, metrics, score, ns: noshowRate(r), pre };
  });
  const ranking = [...people].filter((p) => p.score != null).sort((a, b) => b.score - a.score);

  const byChannel = CHANNELS.map((c) => {
    const list = d.sales.filter((s) => s.channel === c.name);
    const total = list.reduce((s, x) => s + Number(x.value), 0);
    // Atividade só é atribuível ao canal quando a pessoa cuida apenas dele.
    const owners = d.users.filter((u) => u.channels.split(',').includes(c.name));
    const exclusive = owners.length > 0 && owners.every((u) => u.channels.split(',').filter(Boolean).length === 1);
    const act = exclusive ? owners.reduce((a, u) => {
      const r = d.byUser[u.id];
      return { leads: a.leads + r.leads, rm: a.rm + r.rm, rr: a.rr + r.rr, noshow: a.noshow + r.noshow };
    }, { leads: 0, rm: 0, rr: 0, noshow: 0 }) : null;
    const deals = monthDeals.filter((x) => x.channel === c.name).length;
    const won = pipe.won.filter((x) => x.channel === c.name).length, lost = pipe.lost.filter((x) => x.channel === c.name).length;
    return {
      ...c, n: list.length, total, book: list.reduce((s, x) => s + booking(x), 0), act, deals,
      rrBase: act?.rr || deals, win: won + lost ? won / (won + lost) : null,
      cycle: cycleStats(cycleSales.filter((x) => x.channel === c.name)),
    };
  });

  return (
    <Shell user={user} active="/">
      <div className="head">
        <div>
          <h1>Dash V4 Carvalho</h1>
          <div className="sub">Dia útil {cal.elapsed} de {cal.total} · faltam {cal.remaining} dias úteis</div>
        </div>
        <MonthNav month={month} path="/" />
      </div>

      {missing.length > 0 && (
        <div className="alert">Sem lançamento em {fmtDate(lastBD)}: <strong>{missing.map((u) => u.name).join(', ')}</strong>. <Link href={`/lancar?date=${lastBD}`} style={{ textDecoration: 'underline' }}>Lançar agora</Link></div>
      )}
      {!d.hasTeamGoal && <div className="notice err">Este mês ainda não tem metas cadastradas.{user.is_admin && ' Cadastre em “Metas & usuários”.'}</div>}

      <div className="section" style={{ marginTop: 0 }}>
        <h2>Dash geral · Taxas de CRs</h2>
        <div className="grid cr-grid">
          {[
            ['CR1', 'SQL → reunião marcada', team.rm, team.leads, teamGoal.rm],
            ['CR2', 'Marcada → realizada', team.rr, team.rm, teamGoal.rr],
            ['CR3', 'Reunião realizada (comparecimento)', team.rr, team.rr + team.noshow, teamGoal.rr],
            ['CR4', 'Reunião realizada → venda', team.vendas, team.rr, teamGoal.vendas, true],
          ].map(([k, l, n, base, goal, hi]) => (
            <div key={k} className={`card cr${hi ? ' hi' : ''}`}>
              <div className="cr-k">{k}</div>
              <div className="cr-l">{l}</div>
              <div className="cr-n">{num(n)}</div>
              <div className="cr-p">{pctf(base ? n / base : null)}</div>
              <div className="cr-b">{goal ? `${num(n)} de ${num(goal)} da meta` : 'sem meta'}</div>
              <Prog v={n} goal={goal} />
            </div>
          ))}
        </div>
      </div>

      <div className="section">
        <h2>Dash receitas</h2>
        <div className="sub">Realizado no mês</div>
        <div className="grid rec-grid">
          <div className="card rec"><div className="cr-l">Caixa (realizado)</div><div className="rec-v">{brl(team.caixa)}</div><div className="cr-b">{teamGoal.faturamento ? `${brl(team.caixa)} de ${brl(teamGoal.faturamento)} da meta` : 'sem meta'}</div><Prog v={team.caixa} goal={teamGoal.faturamento} /></div>
          <div className="card rec"><div className="cr-l">Booking + one time (realizado)</div><div className="rec-v">{brl(team.bookingOT)}</div><div className="cr-b">sem meta</div></div>
          <div className="card rec"><div className="cr-l">Vendas (logos)</div><div className="rec-v">{num(team.vendas)}</div><div className="cr-b">{teamGoal.vendas ? `meta ${teamGoal.vendas}` : 'sem meta'}</div><Prog v={team.vendas} goal={teamGoal.vendas} /></div>
          <div className="card rec"><div className="cr-l">Ticket médio</div><div className="rec-v">{brl(ticket)}</div><div className="cr-b">{ticketGoal ? `${brl(ticket)} de ${brl(ticketGoal)} da meta` : 'sem meta'}</div><Prog v={ticket} goal={ticketGoal} /></div>
        </div>
      </div>

      <div className="section">
        <h2>Atividade do funil geral</h2>
        <div className="grid funnel">
          {[
            ['Leads', 'leads'], ['Ligações', 'ligacoes'], ['Conexões', 'conexoes'], ['Agendadas', 'rm'], ['Realizadas', 'rr'], ['Vendas', 'vendas'], ['Recomendações', 'recomendacoes'],
          ].map(([label, k], i) => (
            <div className="card cr fn" key={k}>
              <div className="cr-l">{i + 1}. {label}</div>
              <div className="cr-n">{num(team[k])}</div>
              <div className="cr-b">{teamGoal[k] ? `${num(team[k])} de ${num(teamGoal[k])} da meta` : 'sem meta'}</div>
              <Prog v={team[k]} goal={teamGoal[k]} />
            </div>
          ))}
        </div>
      </div>

      <div className="section card">
        <h2>Conversão por canal</h2>
        <div className="tbl">
          <table>
            <thead><tr><th>Canal</th><th>Origem</th><th className="n">Leads</th><th className="n">RM</th><th className="n">RR</th><th className="n">No-show</th><th className="n">Oport.</th><th className="n">Vendas</th><th className="n">Lead→venda</th><th className="n">RR→venda</th><th className="n">Win rate</th><th className="n">Ticket</th><th className="n">Booking</th><th className="n">M1</th><th className="n">Ciclo</th></tr></thead>
            <tbody>
              {byChannel.map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td><td className="muted">{c.group}</td>
                  {c.act ? <><td className="n">{c.act.leads}</td><td className="n">{c.act.rm}</td><td className="n">{c.act.rr}</td><td className="n">{pctf(noshowRate(c.act))}</td></>
                    : <td className="n muted" colSpan={4} title="Quem cuida deste canal também cuida de outros, então a atividade diária não é separada por canal.">compartilhado</td>}
                  <td className="n">{c.deals}</td>
                  <td className="n">{c.n}</td>
                  <td className="n">{c.act?.leads ? pctf(c.n / c.act.leads) : '—'}</td>
                  <td className="n">{c.rrBase ? pctf(c.n / c.rrBase) : '—'}</td>
                  <td className="n">{pctf(c.win)}</td>
                  <td className="n">{c.n ? brl(c.total / c.n) : '—'}</td>
                  <td className="n">{brl(c.book)}</td><td className="n">{brl(c.total)}</td>
                  <td className="n">{c.cycle.avg == null ? '—' : `${num(c.cycle.avg)}d`}</td>
                </tr>
              ))}
              {['Inbound', 'Outbound'].map((g) => {
                const l = byChannel.filter((c) => c.group === g);
                const n = l.reduce((s, c) => s + c.n, 0), t = l.reduce((s, c) => s + c.total, 0), b = l.reduce((s, c) => s + c.book, 0);
                return <tr key={g}><td><strong>Total {g}</strong></td><td colSpan={6} /><td className="n"><strong>{n}</strong></td><td colSpan={3} /><td className="n">{n ? brl(t / n) : '—'}</td><td className="n"><strong>{brl(b)}</strong></td><td className="n"><strong>{brl(t)}</strong></td><td /></tr>;
              })}
            </tbody>
          </table>
        </div>
        <p className="sub">Leads/RM/RR vêm do lançamento diário de quem cuida só daquele canal. Oport. = oportunidades do pipeline com reunião realizada no mês. RR→venda usa o RR do lançamento ou, se não houver, as oportunidades. Win rate = ganhas ÷ (ganhas + perdidas) no pipeline.</p>
      </div>
    </Shell>
  );
}

function Cumulative({ cal, byDay, goal }) {
  const W = 600, H = 220, P = { l: 48, r: 12, t: 12, b: 24 };
  const n = cal.total;
  // Acumulado até cada dia útil (vendas de fim de semana/feriado entram no dia útil seguinte).
  const entries = Object.entries(byDay);
  const real = cal.days.slice(0, cal.elapsed).map((day) => entries.reduce((s, [dd, v]) => (dd <= day ? s + v.faturamento : s), 0));
  const max = Math.max(goal, real[real.length - 1] || 0, 1) * 1.05;
  const x = (i) => P.l + ((W - P.l - P.r) * i) / Math.max(n, 1);
  const y = (v) => H - P.b - ((H - P.t - P.b) * v) / max;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Faturamento acumulado comparado ao pace ideal">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#2a2a2e" />
            <text x={P.l - 6} y={y(t) + 4} fill="#9a9aa2" fontSize="10" textAnchor="end">{brlK(t)}</text>
          </g>
        ))}
        {goal > 0 && <line x1={x(0)} y1={y(0)} x2={x(n)} y2={y(goal)} stroke="#9a9aa2" strokeDasharray="4 4" strokeWidth="1.5" />}
        {real.length > 0 && (
          <polyline fill="none" stroke="#e50914" strokeWidth="2.5" points={[`${x(0)},${y(0)}`, ...real.map((v, i) => `${x(i + 1)},${y(v)}`)].join(' ')} />
        )}
        {real.length > 0 && <circle cx={x(real.length)} cy={y(real[real.length - 1])} r="4" fill="#e50914" />}
        {[1, Math.ceil(n / 2), n].map((i) => <text key={i} x={x(i)} y={H - 6} fill="#9a9aa2" fontSize="10" textAnchor="middle">dia {i}</text>)}
      </svg>
      <div className="legend"><span><i style={{ background: '#e50914' }} />Realizado</span><span><i style={{ background: '#9a9aa2' }} />Pace ideal até a meta</span></div>
    </>
  );
}
