import Link from 'next/link';
import { logout } from './actions';
import { SideNav, SideScrim, SideToggle } from './side';
import { monthLabel, pctf, shiftMonth } from '@/lib/calc';

const ICONS = {
  '/': 'M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z',
  '/closer': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  '/pre-vendas': 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  '/lancar': 'M12 5v14M5 12h14',
  '/pipeline': 'M3 4h18l-7 8v6l-4 2v-8z',
  '/vendas': 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  '/historico': 'M12 8v4l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  '/usuarios': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  '/admin': 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

export function Shell({ user, active, children }) {
  const links = [
    ['/', 'Taxas das CRs'],
    ['/closer', 'Closer'],
    ['/pre-vendas', 'Pré-vendas'],
    ['/lancar', 'Lançar dia'],
    ['/pipeline', 'Pipeline'],
    ['/vendas', 'Lançar vendas'],
    ['/historico', 'Histórico'],
    ...(user.is_admin ? [['/admin', 'Metas'], ['/usuarios', 'Usuários']] : []),
  ];
  return (
    <div className="app">
      <aside className="side" aria-label="Menu">
        <div className="side-head">
          <Link href="/" className="brand"><img className="v4-logo" src="/logo-v4.png" alt="V4" width="28" height="28" /><span>CARVALHO &amp; CO<small>BI Comercial</small></span></Link>
          <SideToggle className="in-side" label="Fechar menu" />
        </div>
        <SideNav>
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={active === href ? 'on' : ''}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[href]} /></svg>
              {label}
            </Link>
          ))}
        </SideNav>
        <div className="side-foot">
          <Link href="/conta" className="me"><span className="avatar">{user.name.charAt(0)}</span><span>{user.name}<small>Minha conta</small></span></Link>
          <form action={logout}><button className="link">Sair</button></form>
        </div>
      </aside>
      <SideScrim />
      <div className="content">
        <header className="top">
          <SideToggle label="Abrir/fechar menu" />
          <Link href="/" className="brand top-brand"><img className="v4-logo" src="/logo-v4.png" alt="V4" width="28" height="28" /> BI Comercial</Link>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}

export function MonthNav({ month, path }) {
  return (
    <div className="pill">
      <Link scroll={false} href={`${path}?month=${shiftMonth(month, -1)}`} aria-label="Mês anterior">‹</Link>
      <strong>{monthLabel(month)}</strong>
      <Link scroll={false} href={`${path}?month=${shiftMonth(month, 1)}`} aria-label="Próximo mês">›</Link>
    </div>
  );
}

// Status do pace: compara realizado com o ideal até hoje.
export function status(p, lowerIsBetter = false) {
  if (lowerIsBetter) return null;
  if (p.goal == null || !p.goal || p.pacePct == null) return { cls: 'neutral', text: 'sem meta' };
  if (p.pacePct >= 1) return { cls: 'good', text: `no pace · ${pctf(p.pacePct)}` };
  if (p.pacePct >= 0.85) return { cls: 'warn', text: `atenção · ${pctf(p.pacePct)}` };
  return { cls: 'bad', text: `abaixo · ${pctf(p.pacePct)}` };
}

export function Kpi({ label, p, fmt, extra }) {
  const st = status(p);
  return (
    <div className="card kpi">
      <div className="label">{label}{st && <span className={`tag ${st.cls}`}>{st.text}</span>}</div>
      <div className="val">{fmt(p.real)}</div>
      <div className="meta">meta {p.goal ? fmt(p.goal) : '—'} · {pctf(p.pct)} atingido</div>
      <div className="bar">
        <i style={{ width: `${Math.min((p.pct || 0) * 100, 100)}%` }} />
        {p.goal ? <b style={{ left: `${Math.min((p.ideal / p.goal) * 100, 100)}%` }} title="Pace ideal hoje" /> : null}
      </div>
      <div className="rows">
        <span>Deveríamos estar</span><span>{fmt(p.ideal)}</span>
        <span>Pace atual / dia</span><span>{fmt(p.perDayNow)}</span>
        <span>Necessário / dia</span><span>{fmt(p.perDay)}</span>
        <span>Projeção do mês</span><span>{fmt(p.projection)} <span className="muted">({pctf(p.projPct)})</span></span>
        {extra}
      </div>
    </div>
  );
}
