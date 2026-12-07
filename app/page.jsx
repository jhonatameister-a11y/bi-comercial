import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { cycleStats, loadMonth, loadPipeline, noshowRate } from '@/lib/data';
import { CHANNELS, NO_CHANNEL, ORIGENS, GOAL_METRICS, ROLES, addDays, booking, brl, brlK, calendar, fmtDate, num, pace, pctf, prevBusinessDay, todayBR, validMonth, weekOf } from '@/lib/calc';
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
    query('SELECT date, rr_date, channel FROM sales WHERE NOT canceled AND rr_date IS NOT NULL AND date >= $1 AND date <= $2', [since, `${month}-31`]),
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
          {cal.total > 0 && (() => {
            const pct = Math.round((cal.elapsed / cal.total) * 100);
            return (
              <div className="month-pct" title={`${pct}% dos dias úteis do mês já passaram`}>
                <span className="month-bar"><span style={{ width: `${pct}%` }} /></span>
                <span><b>{pct}%</b> do mês · faltam <b>{100 - pct}%</b></span>
              </div>
            );
          })()}
        </div>
        <MonthNav month={month} path="/" />
      </div>

      {missing.length > 0 && (
        <div className="alert">Sem lançamento em {fmtDate(lastBD)}: <strong>{missing.map((u) => u.name).join(', ')}</strong>. <Link href={`/lancar?date=${lastBD}`} style={{ textDecoration: 'underline' }}>Lançar agora</Link></div>
      )}
      {!d.hasTeamGoal && <div className="notice err">Este mês ainda não tem metas cadastradas.{user.is_admin && ' Cadastre em “Metas”.'}</div>}

      <div className="section" style={{ marginTop: 0 }}>
        <h2>Dash geral · Taxas de CRs</h2>
        <div className="grid cr-grid">
          {[
            ['CR1', 'Lead → SQL', team.mql, team.leads, teamGoal.mql, false, 'SQL'],
            ['CR2', 'SQL → marcada', team.rm, team.mql, teamGoal.rm, false, 'MARCADAS'],
            ['CR3', 'Marcada → realizada', team.rr, team.rm, teamGoal.rr, false, 'SAL'],
            ['CR4', 'Realizada → venda', team.vendas, team.rr, teamGoal.vendas, true, 'WON'],
          ].map(([k, l, n, base, goal, hi, stage]) => (
            <div key={k} className={`card cr${hi ? ' hi' : ''}`}>
              <div className="cr-k">{k}</div>
              <div className="cr-l">{l}</div>
              <div className="cr-stage">{stage}</div>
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
        <div className="grid funnel nine">
          {[
            ['Leads', 'leads'], ['SQL', 'mql'], ['Ligações', 'ligacoes'], ['Conexões', 'conexoes'], ['Agendadas', 'rm'], ['Realizadas', 'rr'], ['No-show', 'noshow'], ['Vendas', 'vendas'], ['Recomendações', 'recomendacoes'],
          ].map(([label, k], i) => (
            <div className="card cr fn" key={k}>
              <div className="cr-l">{i + 1}. {label}</div>
              <div className="cr-n">{num(team[k])}</div>
              {k === 'noshow' ? (
                <>
                  <div className="cr-b">{team.rr + team.noshow ? `${pctf(team.noshow / (team.rr + team.noshow))} reuniões` : 'sem reuniões'}</div>
                  <div className="cr-pg">{teamGoal.noshow ? <span>máx. {num(teamGoal.noshow)}</span> : null}</div>
                </>
              ) : (
                <>
                  <div className="cr-b">{teamGoal[k] ? `${num(team[k])} de ${num(teamGoal[k])} da meta` : 'sem meta'}</div>
                  <Prog v={team[k]} goal={teamGoal[k]} />
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      <ChannelTable d={d} />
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

// Funil de ponta a ponta por sub-origem: atividade vem do "Lançar dia" por canal; vendas/receita das vendas lançadas.
function ChannelTable({ d }) {
  const F = ['leads', 'mql', 'rm', 'rr', 'noshow'];
  const blank = () => ({ ...Object.fromEntries(F.map((k) => [k, 0])), won: 0, fee: 0, ot: 0, tcv: 0 });
  const add = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k] || 0; return a; };
  const names = [...new Set([...CHANNELS.map((c) => c.name), ...d.chEntries.map((r) => r.channel), ...d.sales.map((s) => s.channel)])];
  const rows = names.map((name) => {
    const meta = CHANNELS.find((c) => c.name === name);
    const r = blank();
    for (const e of d.chEntries) if (e.channel === name) F.forEach((k) => { r[k] += e[k] || 0; });
    for (const s of d.sales) if (s.channel === name) {
      r.won += 1; r.fee += Number(s.recurring || 0); r.ot += Number(s.one_time || 0);
      r.tcv += Number(s.recurring || 0) * (s.months || 0) + Number(s.one_time || 0);
    }
    return { name, sub: meta?.sub || (name === NO_CHANNEL ? 'Sem canal' : name), origem: meta?.origem || (name === NO_CHANNEL ? '—' : 'Canal antigo'), r };
  });
  const active = rows.filter((x) => Object.values(x.r).some(Boolean)).sort((a, b) => b.r.won - a.r.won || b.r.leads - a.r.leads);
  const idle = rows.length - active.length;
  const total = active.reduce((a, x) => add(a, x.r), blank());
  const rate = (n, b) => (b ? n / b : null);
  const crs = (r) => ({ cr1: rate(r.mql, r.leads), cr2: rate(r.rm, r.mql), cr3: rate(r.rr, r.rm), cr4: rate(r.won, r.rr), hit: rate(r.won, r.leads), ns: rate(r.noshow, r.rr + r.noshow) });
  const T = crs(total);
  // Cor de cada taxa comparada à média do time no mês (no-show: quanto menor, melhor).
  const tone = (v, ref, inverse) => (v == null || ref == null ? '' : (inverse ? v <= ref : v >= ref) ? 'c-good' : (inverse ? v <= ref * 1.3 : v >= ref * 0.7) ? 'c-warn' : 'c-badr');
  const Pct = ({ v, k, inverse }) => <td className={`n ${tone(v, T[k], inverse)}`}>{v == null ? '—' : pctf(v)}</td>;
  const Row = ({ label, origem, r, strong }) => {
    const c = crs(r);
    return (
      <tr className={strong ? 'total' : ''}>
        <td>{strong ? <strong>{label}</strong> : label}</td><td className="muted">{origem}</td>
        <td className="n">{num(r.leads)}</td><Pct v={c.cr1} k="cr1" /><td className="n">{num(r.mql)}</td>
        <Pct v={c.cr2} k="cr2" /><td className="n">{num(r.rm)}</td>
        <Pct v={c.cr3} k="cr3" /><td className="n">{num(r.rr)}</td>
        <Pct v={c.cr4} k="cr4" /><td className={`n ${r.won ? 'c-won' : 'muted'}`}>{num(r.won)}</td>
        <Pct v={c.hit} k="hit" /><Pct v={c.ns} k="ns" inverse />
        <td className={`n ${r.fee ? '' : 'muted'}`}>{brl(r.fee)}</td><td className={`n ${r.ot ? '' : 'muted'}`}>{brl(r.ot)}</td>
        <td className="n">{brl(r.fee + r.ot)}</td><td className="n">{brl(r.tcv)}</td>
        <td className="n">{r.won ? brl((r.fee + r.ot) / r.won) : '—'}</td>
      </tr>
    );
  };
  return (
    <div className="section card">
      <h2>Conversão por canal · sub-origem</h2>
      <div className="tbl">
        <table className="ch-table">
          <thead><tr>
            <th>Sub-origem</th><th>Origem</th><th className="n">Leads</th><th className="n">CR1</th><th className="n">SQL</th><th className="n">CR2</th><th className="n">Marcadas</th>
            <th className="n">CR3</th><th className="n">SAL</th><th className="n">CR4</th><th className="n">Won</th><th className="n">Hit rate</th><th className="n">No-show</th>
            <th className="n">Fee</th><th className="n">One time</th><th className="n">Receita total</th><th className="n">TCV</th><th className="n">Ticket</th>
          </tr></thead>
          <tbody>
            {active.map((x) => <Row key={x.name} label={x.sub} origem={x.origem} r={x.r} />)}
            {!active.length && <tr><td colSpan={18} className="muted">Nenhum lançamento por canal nem venda neste mês.</td></tr>}
          </tbody>
          <tfoot>
            {ORIGENS.map((o) => {
              const l = active.filter((x) => x.origem === o);
              return l.length ? <Row key={o} label={`Total ${o}`} origem={o === 'Outbound' ? 'Outbound' : 'Inbound'} r={l.reduce((a, x) => add(a, x.r), blank())} strong /> : null;
            })}
            <Row label="TOTAL" origem="" r={total} strong />
          </tfoot>
        </table>
      </div>
      <p className="sub">CR1 = SQL ÷ leads · CR2 = marcadas ÷ SQL · CR3 = realizadas ÷ marcadas · CR4 = won ÷ SAL · hit rate = won ÷ leads. Cores comparam com a média do time no mês. Fee = recorrente mensal · TCV = fee × meses + one time.{idle ? ` ${idle} canais sem movimento no mês não aparecem.` : ''}</p>
    </div>
  );
}
