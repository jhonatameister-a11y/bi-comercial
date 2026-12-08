import { requireUser } from '@/lib/auth';
import { loadMonth } from '@/lib/data';
import { ROLES, brl, caixa, calendar, num, pctf, todayBR, validMonth } from '@/lib/calc';
import Link from 'next/link';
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
function PaceChart({ id, title, k, unit, goal, byDay, cal, fmt = num }) {
  const F = (v) => fmt(Math.round(v));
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
          <h2>{title}</h2>
        </div>
        <div className="pace-stats">
          <div><span>Realizado</span><b className="c-real">{F(done)}</b></div>
          <div><span>Ideal hoje</span><b className="c-ideal">{F(Math.round(idealNow))}</b></div>
          <div><span>Projeção</span><b className={!goal ? 'c-real' : projEnd >= goal ? 'c-ideal' : 'c-bad'}>{F(Math.round(projEnd))}</b></div>
          <div><span>Meta</span><b>{goal ? F(goal) : '—'}</b></div>
          <div><span>Gap</span><b className={!goal ? '' : ok ? 'c-ideal' : 'c-bad'}>{goal ? `${diff >= 0 ? '+' : ''}${F(Math.round(diff))}` : '—'}</b></div>
        </div>
      </div>
      <div className="pace-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={title}>
          <defs>
            <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f5b83d" stopOpacity=".35" /><stop offset="1" stopColor="#f5b83d" stopOpacity="0" /></linearGradient>
            <filter id={`f-${id}`} x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={P} x2={W - P} y1={y((max / 1.08) * f)} y2={y((max / 1.08) * f)} stroke="#ffffff" strokeOpacity=".06" strokeDasharray="3 6" vectorEffect="non-scaling-stroke" />)}
          {bars.filter((b) => b.past && b.v).map(({ v, i }) => { const h = (v / dMax) * (H - 2 * P) * 0.35; return <rect key={i} x={x(i) - bw / 2} y={H - P - h} width={bw} height={h} rx="2" fill="#ffffff" fillOpacity=".85" />; })}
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
              data-tip={`${WD[new Date(Date.parse(all[i])).getUTCDay()]} ${all[i].slice(8)}/${all[i].slice(5, 7)} · ${past ? `${F(v)} ${unit} no dia` : 'ainda não chegou'}${past ? ` · acumulado ${F(real[i])}` : ''}`} />
          ))}
        </div>
        <div className="pace-y"><span>{F(Math.round(max / 1.08))}</span><span>{F(Math.round(max / 2.16))}</span><span>0</span></div>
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

const Av = ({ u }) => (
  <span className="goal-av">{u.photo ? <img src={u.photo} alt="" style={{ objectPosition: `${(u.photo_pos || '50 50').split(' ')[0]}% ${(u.photo_pos || '50 50').split(' ')[1]}%` }} /> : u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
);

// Card individual: valor / meta, % da meta, barra, gap para o pace de hoje e quanto falta por dia útil.
// Gap = ideal até o fim de hoje (meta × dias úteis até hoje ÷ dias úteis do mês) − realizado.
function ICard({ label, v, goal, today, left, pace = 1, rate, rateGoal, note, fmt = num }) {
  if (rate !== undefined) {
    const ok = rateGoal ? rate >= rateGoal : null;
    return (
      <div className={`card ic${ok === false ? ' ic-bad' : ''}`}>
        <div className="ic-h"><span>{label}</span></div>
        <div className="ic-n">{rate == null ? '—' : pctf(rate)}{rateGoal ? <small> / {pctf(rateGoal)}</small> : null}</div>
        <div className={`ic-note ${ok == null ? '' : ok ? 'good' : 'bad'}`}>{note}</div>
      </div>
    );
  }
  const p = goal ? v / goal : null;
  const falta = Math.max((goal || 0) - v, 0);
  const gapRaw = (goal || 0) * pace - v;
  const gap = fmt === num ? Math.ceil(gapRaw - 1e-9) : Math.round(gapRaw);
  return (
    <div className="card ic">
      <div className="ic-h"><span>{label}</span>{p != null && <b>{pctf(p)}</b>}</div>
      <div className={`ic-n${fmt === num ? '' : ' money'}`}>{fmt(v)}{goal ? <small> / {fmt(goal)}</small> : null}</div>
      <div className="ic-bar"><i style={{ width: `${Math.min((p || 0) * 100, 100)}%` }} /></div>
      <div className="ic-f">{goal ? (gap > 0 ? <span className="ic-today" title={`Feito hoje: ${fmt(today)}`}>gap hoje: <b>{fmt(gap)}</b></span> : <span className="ic-today ok" title={`Feito hoje: ${fmt(today)}`}>✓ no pace</span>) : <span className="ic-today">hoje: {fmt(today)}</span>}{goal ? <span>faltam <b>{fmt(falta)}</b> · <b>{fmt === num ? (falta / Math.max(left, 1)).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : fmt(falta / Math.max(left, 1))}</b>/dia</span> : <span>sem meta</span>}</div>
    </div>
  );
}

function Individual({ d, list, sp, month, cal }) {
  if (!list.length) return null;
  const view = sp.view === 'comparar' ? 'comparar' : 'individual';
  const sel = list.find((u) => String(u.id) === sp.sdr) || list[0];
  const href = (q) => `/pre-vendas?${new URLSearchParams({ month, ...q })}`;
  const today = todayBR();
  const left = cal.days.filter((x) => x >= today).length;
  const pace = cal.days.length ? cal.days.filter((x) => x <= today).length / cal.days.length : 1;
  const todayOf = (u) => (d.entries || []).find((e) => e.user_id === u.id && e.date === today) || {};
  const stats = (u) => {
    const r = d.byUser[u.id] || {};
    const lig = r.ligacoes || 0, con = r.conexoes || 0, rm = r.rm || 0, rr = r.rr || 0;
    return { r, lig, con, rm, rr, leads: r.leads || 0, vendas: r.vendas || 0, conRate: lig ? con / lig : null, marRate: con ? rm / con : null };
  };
  return (
    <div className="section indiv" style={{ marginTop: 8 }}>
      <h2 className="sec-title">Acompanhamento individual</h2>
      <div className="seg-tabs">
        <Link scroll={false} className={view === 'individual' ? 'on' : ''} href={href({ view: 'individual', sdr: sel.id })}>Individual</Link>
        <Link scroll={false} className={view === 'comparar' ? 'on' : ''} href={href({ view: 'comparar' })}>Comparar</Link>
      </div>
      {view === 'individual' ? (() => {
        const s = stats(sel), g = d.goals[sel.id] || {}, t = todayOf(sel);
        const gCon = g.ligacoes && g.conexoes ? g.conexoes / g.ligacoes : null;
        const gMar = g.conexoes && g.rm ? g.rm / g.conexoes : null;
        const steps = [['Lead', s.leads], ['Marcadas', s.rm], ['SAL', s.rr], ['Won', s.vendas]];
        return (
          <>
            <div className="card sdr-pick">
              <div className="sp-l">SDR selecionado</div>
              <details className="sp-dd">
                <summary><Av u={sel} /><b>{sel.name}</b><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg></summary>
                <div className="sp-menu">{list.map((u) => <Link scroll={false} key={u.id} href={href({ view: 'individual', sdr: u.id })} className={u.id === sel.id ? 'on' : ''}><Av u={u} />{u.name}</Link>)}</div>
              </details>
            </div>
            <div className="grid ic-grid seven">
              <ICard label="Leads abertos" v={s.leads} goal={g.leads} today={t.leads || 0} left={left} pace={pace} />
              <ICard label="Total de ligações" v={s.lig} goal={g.ligacoes} today={t.ligacoes || 0} left={left} pace={pace} />
              <ICard label="Ligações conectadas" v={s.con} goal={g.conexoes} today={t.conexoes || 0} left={left} pace={pace} />
              <ICard label="Reuniões marcadas" v={s.rm} goal={g.rm} today={t.rm || 0} left={left} pace={pace} />
              <ICard label="Reuniões realizadas" v={s.rr} goal={g.rr} today={t.rr || 0} left={left} pace={pace} />
              <ICard label="Conectada p/ marcada" rate={s.marRate} rateGoal={gMar} note={gMar ? (s.marRate >= gMar ? 'acima da meta' : 'abaixo da meta') : `${num(s.rm)} de ${num(s.con)} conexões`} />
              {(() => { const ns = s.r.noshow || 0, over = g.noshow && ns > g.noshow; return (
                <div className={`card ic${over ? ' ic-bad' : ''}`}>
                  <div className="ic-h"><span>No-show</span>{s.rr + ns ? <b>{pctf(ns / (s.rr + ns))}</b> : null}</div>
                  <div className="ic-n">{num(ns)}{g.noshow ? <small> / máx. {num(g.noshow)}</small> : null}</div>
                  <div className="ic-f"><span className="ic-today">hoje: {num(t.noshow || 0)}</span><span>{s.rr + ns ? `${pctf(ns / (s.rr + ns))} das reuniões` : 'sem reuniões'}</span></div>
                </div>
              ); })()}
            </div>
            <div className="card sdr-funnel">
              <div className="sf-h"><h3>Funil de vendas de {sel.name.split(' ')[0]}</h3><span>taxa = etapa / etapa anterior</span></div>
              <div className="sf-row">
                {steps.map(([l, v], i) => (
                  <div key={l} className="sf-step-wrap">
                    {i > 0 && <div className="sf-arrow">→<small>{steps[i - 1][1] ? pctf(v / steps[i - 1][1]) : '—'}</small></div>}
                    <div className="sf-step"><b>{num(v)}</b><span>{l}</span></div>
                  </div>
                ))}
              </div>
              <div className="sf-foot"><b>No-show</b> {num(s.r.noshow || 0)} · {pctf(s.rr + (s.r.noshow || 0) ? (s.r.noshow || 0) / (s.rr + (s.r.noshow || 0)) : null)} das reuniões{g.noshow ? ` · máx. ${num(g.noshow)}` : ''}</div>
            </div>
          </>
        );
      })() : (
        <div className="card table-wrap">
          <table className="cmp">
            <thead><tr><th>SDR</th><th>Leads</th><th>Ligações</th><th>Conectadas</th><th>% conect.</th><th>Marcadas</th><th>Conect.→marc.</th><th>Realizadas</th><th>No-show</th><th>Vendas</th></tr></thead>
            <tbody>
              {list.map((u) => {
                const s = stats(u), g = d.goals[u.id] || {};
                const c = (v, gl) => <td>{num(v)}{gl ? <small> / {num(gl)}</small> : null}</td>;
                return (
                  <tr key={u.id}>
                    <td><Link scroll={false} href={href({ view: 'individual', sdr: u.id })} className="cmp-u"><Av u={u} />{u.name}</Link></td>
                    {c(s.leads, g.leads)}{c(s.lig, g.ligacoes)}{c(s.con, g.conexoes)}<td>{pctf(s.conRate)}</td>
                    {c(s.rm, g.rm)}<td>{pctf(s.marRate)}</td>{c(s.rr, g.rr)}<td>{num(s.r.noshow || 0)}</td><td>{num(s.vendas)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CloserIndividual({ d, list, sp, month, cal, gerRR, gerNS }) {
  if (!list.length) return null;
  const view = sp.view === 'comparar' ? 'comparar' : 'individual';
  const sel = list.find((u) => String(u.id) === sp.closer) || list[0];
  const href = (q) => `/closer?${new URLSearchParams({ month, ...q })}`;
  const today = todayBR();
  const left = cal.days.filter((x) => x >= today).length;
  const pace = cal.days.length ? cal.days.filter((x) => x <= today).length / cal.days.length : 1;
  const stats = (u) => {
    const r = d.byUser[u.id] || {};
    // Com a Base de Negociações preenchida no mês, o SAL de cada closer vem de lá (reunião acontecida).
    const rr = d.sal?.has ? d.sal.byUser[u.id] || 0 : u.role === 'closer' ? d.team.rr - gerRR : r.rr || 0;
    const ns = u.role === 'closer' ? d.team.noshow - gerNS : r.noshow || 0;
    const mine = d.sales.filter((x) => x.closer_id === u.id);
    const ot = mine.reduce((a, x) => a + Number(x.one_time || 0), 0);
    const com = ot + mine.reduce((a, x) => a + Number(x.recurring || 0) * (x.months || 0), 0);
    const sem = ot + mine.reduce((a, x) => a + Number(x.recurring || 0), 0);
    const hoje = mine.filter((x) => x.date === today);
    const cx = mine.reduce((a, x) => a + caixa(x), 0);
    return { r, rr, ns, vendas: mine.length, ot, cx, com, sem, prop: r.propostas || 0, rec: r.recomendacoes || 0,
      ticket: mine.length ? ot / mine.length : null, conv: rr ? mine.length / rr : null,
      vHoje: hoje.length, cxHoje: hoje.reduce((a, x) => a + caixa(x), 0) };
  };
  const todayE = (u) => (d.entries || []).find((e) => e.user_id === u.id && e.date === today) || {};
  return (
    <div className="section indiv" style={{ marginTop: 8 }}>
      <h2 className="sec-title">Acompanhamento individual</h2>
      <div className="seg-tabs">
        <Link scroll={false} className={view === 'individual' ? 'on' : ''} href={href({ view: 'individual', closer: sel.id })}>Individual</Link>
        <Link scroll={false} className={view === 'comparar' ? 'on' : ''} href={href({ view: 'comparar' })}>Comparar</Link>
      </div>
      {view === 'individual' ? (() => {
        const s = stats(sel), g = d.goals[sel.id] || {}, t = todayE(sel);
        const ch = (d.churn || []).filter((c) => c.closer_id === sel.id);
        const chOT = ch.reduce((a, c) => a + Number(c.one_time || 0), 0), chMRR = ch.reduce((a, c) => a + Number(c.recurring || 0), 0), chBK = ch.reduce((a, c) => a + Number(c.booking || 0), 0);
        return (
          <>
            <div className="card sdr-pick">
              <div className="sp-l">Closer selecionado</div>
              <details className="sp-dd">
                <summary><Av u={sel} /><b>{sel.name}</b><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg></summary>
                <div className="sp-menu">{list.map((u) => <Link scroll={false} key={u.id} href={href({ view: 'individual', closer: u.id })} className={u.id === sel.id ? 'on' : ''}><Av u={u} />{u.name}</Link>)}</div>
              </details>
            </div>
            <div className="grid ic-grid">
              <ICard label="Caixa M1" v={s.cx} goal={g.faturamento} today={s.cxHoje} left={left} pace={pace} fmt={brl} />
              <ICard label="Reuniões realizadas" v={s.rr} goal={g.rr} today={d.sal?.has ? d.sal.byUserDay[`${sel.id}|${today}`] || 0 : t.rr || 0} left={left} pace={pace} />
              <ICard label="Vendas" v={s.vendas} goal={g.vendas} today={s.vHoje} left={left} pace={pace} />
              <ICard label="Conversão" rate={s.conv} note={`${num(s.vendas)} vendas ÷ ${num(s.rr)} realizadas`} />
              <ICard label="Recomendações" v={s.rec} goal={g.recomendacoes} today={t.recomendacoes || 0} left={left} pace={pace} />
              <ICard label="No-show" rate={s.rr + s.ns ? s.ns / (s.rr + s.ns) : null} note={`${num(s.ns)} no-shows das reuniões`} />
            </div>
            <div className="grid ic-grid">
              <div className="card ic"><div className="ic-h"><span>Ticket médio</span>{g.ticket && s.ticket != null ? <b>{pctf(s.ticket / g.ticket)}</b> : null}</div><div className="ic-n">{s.ticket == null ? '—' : brl(s.ticket)}{g.ticket ? <small> / {brl(g.ticket)}</small> : null}</div><div className="ic-note">one time ÷ vendas</div></div>
              <div className="card ic"><div className="ic-h"><span>Assinado com booking</span></div><div className="ic-n">{brl(s.com)}</div><div className="ic-note">one time + mensal × meses</div></div>
              <div className="card ic"><div className="ic-h"><span>Assinado sem booking</span></div><div className="ic-n">{brl(s.sem)}</div><div className="ic-note">one time + 1º mês</div></div>
              <div className={`card ic${ch.length ? ' ic-churn' : ''}`}>
                <div className="ic-h"><span>Cancelamento M1</span><b>{num(ch.length)}</b></div>
                <div className="ic-n money">{brl(chOT + chMRR)}<small>one time {brl(chOT)} · mensal {brl(chMRR)} · booking {brl(chBK)}</small></div>
                <div className="ic-note">{ch.length ? ch.map((c) => c.client).join(', ') : 'nenhum no mês'}</div>
              </div>
            </div>
          </>
        );
      })() : (
        <div className="card table-wrap">
          <table className="cmp">
            <thead><tr><th>Closer</th><th>Realizadas</th><th>Propostas</th><th>Vendas</th><th>Conversão</th><th>Caixa</th><th>Ticket</th><th>Recomendações</th><th>No-show</th><th>Com booking</th></tr></thead>
            <tbody>
              {list.map((u) => {
                const s = stats(u), g = d.goals[u.id] || {};
                return (
                  <tr key={u.id}>
                    <td><Link scroll={false} href={href({ view: 'individual', closer: u.id })} className="cmp-u"><Av u={u} />{u.name}</Link></td>
                    <td>{num(s.rr)}</td><td>{num(s.prop)}</td><td>{num(s.vendas)}{g.vendas ? <small> / {num(g.vendas)}</small> : null}</td><td>{pctf(s.conv)}</td>
                    <td>{brl(s.cx)}{g.faturamento ? <small> / {brl(g.faturamento)}</small> : null}</td><td>{s.ticket == null ? '—' : brl(s.ticket)}</td>
                    <td>{num(s.rec)}{g.recomendacoes ? <small> / {num(g.recomendacoes)}</small> : null}</td><td>{num(s.ns)}</td><td>{brl(s.com)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Agenda das calls (planilha de pré-vendas): o que está por vir e o que passou sem desfecho.
function Agenda({ items, who }) {
  const today = todayBR();
  const in7 = new Date(Date.parse(today) + 7 * 864e5).toISOString().slice(0, 10);
  const pend = items.filter((x) => x.status === 'pendente');
  const next = pend.filter((x) => x.date >= today);
  const late = pend.filter((x) => x.date < today);
  const hoje = next.filter((x) => x.date === today).length;
  const semana = next.filter((x) => x.date <= in7).length;
  const fd = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
  const Row = ({ x }) => <li><span className="ag-d">{fd(x.date)}</span><b>{x.empresa}</b><span className="muted">{who(x)}{x.canal ? ` · ${x.canal}` : ''}</span></li>;
  return (
    <div className="grid agenda-grid">
      <div className="card agenda">
        <div className="ag-h"><span>Calls a acontecer</span><b>{num(next.length)}</b></div>
        <div className="ag-sub">hoje: <b>{num(hoje)}</b> · próximos 7 dias: <b>{num(semana)}</b></div>
        <ul className="ag-list">{next.slice(0, 8).map((x) => <Row key={x.id} x={x} />)}{!next.length && <li className="muted">Nenhuma call marcada.</li>}</ul>
        {next.length > 8 && <div className="ag-more">+{next.length - 8} calls</div>}
      </div>
      <div className={`card agenda${late.length ? ' ag-late' : ''}`}>
        <div className="ag-h"><span>Sem desfecho</span><b>{num(late.length)}</b></div>
        <div className="ag-sub">data já passou e não está como realizada nem no-show</div>
        <ul className="ag-list">{late.slice(-8).reverse().map((x) => <Row key={x.id} x={x} />)}{!late.length && <li className="muted">Tudo com desfecho. 👏</li>}</ul>
        {late.length > 8 && <div className="ag-more">+{late.length - 8} calls</div>}
      </div>
    </div>
  );
}

// Página por função: closer ou pré-vendas, uma linha de cards por pessoa.
export async function PeoplePage({ searchParams, kind }) {
  const user = await requireUser();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const d = await loadMonth(month);
  const closer = kind === 'closer';
  const has = (u, f) => (u.funcs || '').split(',').includes(f);
  const list = d.users.filter((u) => has(u, closer ? 'closer' : 'pre'));
  // Reuniões da gerente como closer já entram no realizado da pré-venda; o closer fica com o restante do time.
  const gerNS = d.users.filter((u) => u.role === 'gerente').reduce((a, u) => a + (d.byUser[u.id]?.noshow || 0), 0);
  const gerRR = d.users.filter((u) => u.role === 'gerente').reduce((a, u) => a + (d.byUser[u.id]?.rr || 0), 0);

  return (
    <Shell user={user} active={closer ? '/closer' : '/pre-vendas'}>
      <div className="head">
        <div>
          <h1>{closer ? 'Closer' : 'Pré-vendas'}</h1>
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
          <>
          <h2 className="sec-title">Pré-vendas pace geral</h2>
          <div className="grid pace-grid" style={{ marginBottom: 28 }}>
            <PaceChart id="leads" title="Pace de abertura de leads" k="leads" unit="leads" goal={goal('leads')} byDay={byDay} cal={cal} />
            <PaceChart id="lig" title="Pace de ligações" k="ligacoes" unit="ligações" goal={goal('ligacoes')} byDay={byDay} cal={cal} />
            <PaceChart id="rm" title="Pace de agendamentos" k="rm" unit="agendamentos" goal={goal('rm')} byDay={byDay} cal={cal} />
            <PaceChart id="rr" title="Pace de realizadas" k="rr" unit="realizadas" goal={goal('rr')} byDay={byDay} cal={cal} />
          </div>
          <Individual d={d} list={list} sp={sp} month={month} cal={cal} />
          </>
        );
      })()}
      {closer && (() => {
        const cal = calendar(month);
        const ids = new Set(list.map((u) => u.id));
        const ger = new Set(d.users.filter((u) => u.role === 'gerente').map((u) => u.id));
        const byDay = {};
        for (const x of d.sales) if (ids.has(x.closer_id)) { const o = (byDay[x.date] ||= {}); o.vendas = (o.vendas || 0) + 1; o.caixa = (o.caixa || 0) + caixa(x); }
        if (d.sal?.has) { for (const k of Object.keys(d.sal.byUserDay)) { const [uid, dt] = k.split('|'); if (ids.has(Number(uid))) { const o = (byDay[dt] ||= {}); o.rr = (o.rr || 0) + d.sal.byUserDay[k]; } } }
        else for (const e of d.entries || []) if (!ger.has(e.user_id)) { const o = (byDay[e.date] ||= {}); o.rr = (o.rr || 0) + (e.rr || 0); }
        const goal = (k) => list.reduce((a, u) => a + (d.goals[u.id]?.[k] || 0), 0);
        return (
          <>
            <h2 className="sec-title">Closer pace geral</h2>
            <div className="grid pace-grid" style={{ marginBottom: 28 }}>
              <PaceChart id="caixa" title="Pace de caixa M1" k="caixa" unit="em caixa" goal={goal('faturamento')} byDay={byDay} cal={cal} fmt={brl} />
              <PaceChart id="vendas" title="Pace de vendas" k="vendas" unit="vendas" goal={goal('vendas')} byDay={byDay} cal={cal} />
              <PaceChart id="crr" title="Pace de reuniões realizadas" k="rr" unit="realizadas" goal={goal('rr')} byDay={byDay} cal={cal} />
            </div>
            <CloserIndividual d={d} list={list} sp={sp} month={month} cal={cal} gerRR={gerRR} gerNS={gerNS} />
          </>
        );
      })()}
    </Shell>
  );
}
