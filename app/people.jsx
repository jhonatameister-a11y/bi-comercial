import { requireUser } from '@/lib/auth';
import { loadMonth } from '@/lib/data';
import { ROLES, brl, calendar, num, pctf, todayBR, validMonth } from '@/lib/calc';
import { MonthNav, Shell } from './ui';

const Prog = ({ v, goal }) => {
  if (!goal) return <div className="cr-pg" />;
  return <div className="cr-pg"><span>{pctf(v / goal)} feito</span><span>{pctf(1 - Math.min(v / goal, 1))} falta</span></div>;
};

function Card({ label, value, goal, fmt = num, sub }) {
  return (
    <div className="card cr fn">
      <div className="cr-l">{label}</div>
      <div className="cr-n">{value == null ? '—' : fmt(value)}</div>
      <div className="cr-b">{sub ?? (goal ? `${fmt(value || 0)} de ${fmt(goal)} da meta` : 'sem meta')}</div>
      {sub ? <div className="cr-pg" /> : <Prog v={value || 0} goal={goal} />}
    </div>
  );
}

// Pace acumulado: verde = ideal do dia (meta ÷ dias úteis), amarelo = realizado acumulado (com área e brilho).
function PaceChart({ id, title, k, unit, goal, byDay, cal }) {
  const W = 1000, H = 240, P = 10;
  // Eixo com todos os dias do mês (1 ao último); ideal e projeção só andam em dia útil.
  const ym = (cal.days[0] || todayBR()).slice(0, 7);
  const last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  const all = Array.from({ length: last }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const n = cal.days.length;
  const biz = new Set(cal.days);
  let c = 0;
  const bizCum = all.map((d) => (biz.has(d) ? ++c : c));
  const today = todayBR();
  const nowIdx = all.filter((d) => d <= today).length - 1;
  const daily = all.map((d) => byDay[d]?.[k] || 0);
  let acc = 0;
  const real = all.slice(0, nowIdx + 1).map((_, i) => (acc += daily[i]));
  const ideal = all.map((_, i) => (n ? (goal * bizCum[i]) / n : 0));
  const done = real[real.length - 1] || 0;
  const rate = cal.elapsed ? done / cal.elapsed : 0;
  const proj = nowIdx >= 0 ? all.map((_, i) => (i < nowIdx ? null : done + rate * (bizCum[i] - bizCum[nowIdx]))) : [];
  const projEnd = proj.length ? proj[proj.length - 1] : 0;
  const dMax = Math.max(...daily.slice(0, nowIdx + 1), 1);
  const max = Math.max(goal, ...real, projEnd, 1) * 1.08;
  const N = all.length;
  const x = (i) => P + (i / Math.max(N - 1, 1)) * (W - 2 * P);
  const y = (v) => H - P - (v / max) * (H - 2 * P);
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const idealNow = nowIdx >= 0 ? ideal[nowIdx] : 0;
  const diff = done - idealNow;
  const ok = goal && diff >= 0;
  const area = real.length ? `${line(real)}L${x(real.length - 1).toFixed(1)},${H - P}L${x(0).toFixed(1)},${H - P}Z` : '';
  const projLine = proj.map((v, i) => (v == null ? '' : `${i === nowIdx ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join('');
  const bw = ((W - 2 * P) / N) * 0.6;
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const bars = daily.map((v, i) => ({ v, i, past: i <= nowIdx, isBiz: biz.has(all[i]) }));
  return (
    <div className="card pace-card">
      <div className="pace-head">
        <div>
          <div className="pace-eyebrow">Pace acumulado · mês completo</div>
          <h2>{title}</h2>
        </div>
        <div className="pace-stats">
          <div><span>Realizado</span><b className="c-real">{num(done)}</b></div>
          <div><span>Ideal hoje</span><b className="c-ideal">{num(Math.round(idealNow))}</b></div>
          <div><span>Projeção</span><b className={!goal ? 'c-real' : projEnd >= goal ? 'c-ideal' : 'c-bad'}>{num(Math.round(projEnd))}</b></div>
          <div><span>Meta</span><b>{goal ? num(goal) : '—'}</b></div>
          <div><span>Gap</span><b className={!goal ? '' : ok ? 'c-ideal' : 'c-bad'}>{goal ? `${diff >= 0 ? '+' : ''}${num(Math.round(diff))}` : '—'}</b></div>
        </div>
      </div>
      <div className="pace-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={title}>
          <defs>
            <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f5b83d" stopOpacity=".35" /><stop offset="1" stopColor="#f5b83d" stopOpacity="0" /></linearGradient>
            <filter id={`f-${id}`} x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={P} x2={W - P} y1={y((max / 1.08) * f)} y2={y((max / 1.08) * f)} stroke="#ffffff" strokeOpacity=".06" strokeDasharray="3 6" vectorEffect="non-scaling-stroke" />)}
          {bars.filter((b) => b.past && b.v).map(({ v, i }) => { const h = (v / dMax) * (H - 2 * P) * 0.35; return <rect key={i} x={x(i) - bw / 2} y={H - P - h} width={bw} height={h} rx="2" fill="#ffffff" fillOpacity=".09" />; })}
          {bars.filter((b) => b.past && !b.v && b.isBiz).map(({ i }) => <rect key={`z${i}`} x={x(i) - bw / 2} y={H - P - 3} width={bw} height={3} rx="1" fill="#e5141e" fillOpacity=".7" />)}
          {nowIdx >= 0 && <line x1={x(nowIdx)} x2={x(nowIdx)} y1={P} y2={H - P} stroke="#ffffff" strokeOpacity=".12" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
          {goal > 0 && <path d={line(ideal)} fill="none" stroke="#2ee59d" strokeWidth="2" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" filter={`url(#f-${id})`} />}
          {area && <path d={area} fill={`url(#g-${id})`} />}
          {projLine && <path d={projLine} fill="none" stroke="#ff7a1a" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
          {real.length > 0 && <path d={line(real)} fill="none" stroke="#f5b83d" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" filter={`url(#f-${id})`} />}
        </svg>
        <div className="pace-hover">
          {bars.map(({ v, i, past }) => (
            <div key={i} className="ph-col" style={{ left: `${(x(i) / W) * 100}%` }}
              data-tip={`${WD[new Date(Date.parse(all[i])).getUTCDay()]} ${all[i].slice(8)}/${all[i].slice(5, 7)} · ${past ? `${num(v)} ${unit} no dia` : 'ainda não chegou'}${past ? ` · acumulado ${num(real[i])}` : ''}`} />
          ))}
        </div>
        <div className="pace-y"><span>{num(Math.round(max / 1.08))}</span><span>{num(Math.round(max / 2.16))}</span><span>0</span></div>
      </div>
      <div className="pace-x">
        {all.map((d, i) => (
          <span key={d} className={`${biz.has(d) ? '' : 'we'}${i === nowIdx ? ' now' : ''}`} style={{ left: `${(x(i) / W) * 100}%` }}>{+d.slice(8)}</span>
        ))}
      </div>
      <div className="pace-legend"><span><i className="lg-ideal" />Ideal dia</span><span><i className="lg-real" />Realizado</span><span><i className="lg-proj" />Projeção</span><span><i className="lg-bar" />Feito no dia</span><span className={`tag ${!goal ? 'neutral' : ok ? 'good' : 'bad'}`}>{!goal ? 'sem meta' : ok ? 'no pace' : 'abaixo do pace'}</span></div>
    </div>
  );
}

// Página por função: closer ou pré-vendas, uma linha de cards por pessoa.
export async function PeoplePage({ searchParams, kind }) {
  const user = await requireUser();
  const month = validMonth((await searchParams).month);
  const d = await loadMonth(month);
  const closer = kind === 'closer';
  const list = d.users.filter((u) => (closer ? ['closer', 'gerente'].includes(u.role) : u.role !== 'closer'));
  // Reuniões da gerente como closer já entram no realizado da pré-venda; o closer fica com o restante do time.
  const gerNS = d.users.filter((u) => u.role === 'gerente').reduce((a, u) => a + (d.byUser[u.id]?.noshow || 0), 0);
  const gerRR = d.users.filter((u) => u.role === 'gerente').reduce((a, u) => a + (d.byUser[u.id]?.rr || 0), 0);

  return (
    <Shell user={user} active={closer ? '/closer' : '/pre-vendas'}>
      <div className="head">
        <div>
          <h1>{closer ? 'Closer' : 'Pré-vendas'}</h1>
          <div className="sub">Realizado do mês por pessoa · meta individual</div>
        </div>
        <MonthNav month={month} path={closer ? '/closer' : '/pre-vendas'} />
      </div>
      {!closer && (() => {
        const cal = calendar(month);
        // Soma do time de pré-vendas, dia a dia, e meta = soma das metas individuais.
        const byDay = {};
        const ids = new Set(list.map((u) => u.id));
        for (const e of d.entries || []) if (ids.has(e.user_id)) { const o = (byDay[e.date] ||= {}); for (const k of ['leads', 'ligacoes', 'rm', 'rr']) o[k] = (o[k] || 0) + (e[k] || 0); }
        const goal = (k) => list.reduce((a, u) => a + (d.goals[u.id]?.[k] || 0), 0);
        return (
          <div className="grid pace-grid" style={{ marginBottom: 28 }}>
            <PaceChart id="leads" title="Pace de abertura de leads" k="leads" unit="leads" goal={goal('leads')} byDay={byDay} cal={cal} />
            <PaceChart id="lig" title="Pace de ligações" k="ligacoes" unit="ligações" goal={goal('ligacoes')} byDay={byDay} cal={cal} />
            <PaceChart id="rm" title="Pace de agendamentos" k="rm" unit="agendamentos" goal={goal('rm')} byDay={byDay} cal={cal} />
            <PaceChart id="rr" title="Pace de realizadas" k="rr" unit="realizadas" goal={goal('rr')} byDay={byDay} cal={cal} />
          </div>
        );
      })()}
      {list.map((u) => {
        const r = d.byUser[u.id] || {};
        const g = d.goals[u.id] || {};
        const rr = closer && u.role === 'closer' ? d.team.rr - gerRR : r.rr || 0;
        const ns = closer && u.role === 'closer' ? d.team.noshow - gerNS : r.noshow || 0;
        const mine = d.sales.filter((s) => s.closer_id === u.id);
        const ot = mine.reduce((a, s) => a + Number(s.one_time || 0), 0);
        const comBooking = ot + mine.reduce((a, s) => a + Number(s.recurring || 0) * (s.months || 0), 0);
        const semBooking = ot + mine.reduce((a, s) => a + Number(s.recurring || 0), 0);
        return (
          <div className="section" key={u.id} style={{ marginTop: 0, marginBottom: 28 }}>
            <h2>{u.name} <span className="muted" style={{ fontFamily: 'Inter', fontSize: 12, letterSpacing: 0, textTransform: 'none' }}>· {ROLES[u.role] || 'sem função'}</span></h2>
            <div className={`grid funnel${closer ? ' six' : ''}`}>
              {closer ? (
                <>
                  <Card label="Realizadas" value={rr} goal={g.rr} />
                  <Card label="Vendas" value={r.vendas || 0} goal={g.vendas} />
                  <Card label="Conversão" value={rr ? (r.vendas || 0) / rr : null} fmt={pctf} sub={`${num(r.vendas || 0)} vendas ÷ ${num(rr)} realizadas`} />
                  <Card label="Caixa" value={ot} goal={g.faturamento} fmt={brl} />
                  <Card label="Ticket médio" value={r.vendas ? r.faturamento / r.vendas : null} fmt={brl} sub="1º mês + one time ÷ vendas" />
                  <Card label="Recomendações" value={r.recomendacoes || 0} goal={g.recomendacoes} />
                  <Card label="No-show" value={ns} sub={`${pctf(rr + ns ? ns / (rr + ns) : null)} das reuniões`} />
                  <Card label="Assinado com booking" value={comBooking} fmt={brl} sub="one time + mensal × meses" />
                  <Card label="Assinado sem booking" value={semBooking} fmt={brl} sub="one time + 1º mês" />
                </>
              ) : (
                <>
                  <Card label="Leads" value={r.leads || 0} goal={g.leads} />
                  <Card label="Ligações" value={r.ligacoes || 0} goal={g.ligacoes} />
                  <Card label="Conexões" value={r.conexoes || 0} goal={g.conexoes} />
                  <Card label="Agendadas" value={r.rm || 0} goal={g.rm} />
                  <Card label="Realizadas" value={r.rr || 0} goal={g.rr} />
                  <Card label="No-show" value={r.noshow || 0} sub={`${pctf((r.rr || 0) + (r.noshow || 0) ? (r.noshow || 0) / ((r.rr || 0) + (r.noshow || 0)) : null)} das reuniões`} />
                </>
              )}
            </div>
          </div>
        );
      })}
    </Shell>
  );
}
