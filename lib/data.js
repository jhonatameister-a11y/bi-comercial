import { query } from './db';
import { ENTRY_FIELDS, booking } from './calc';

const FIELDS = ENTRY_FIELDS.map(([k]) => k);

export async function activeUsers() {
  return query('SELECT id, name, email, role, funcs, photo, photo_pos, is_admin, active, channels, sort, (pass IS NOT NULL) AS has_pass FROM users ORDER BY sort, id');
}

export async function loadMonth(month) {
  // Puxa as planilhas do mês antes de montar (no máx. a cada 3 min).
  // Roda depois da resposta, para não deixar a página lenta.
  try { const { after } = await import('next/server'); after(async () => { try { const { syncMonth } = await import('./sheets'); await syncMonth(month); } catch {} }); } catch {}
  const like = `${month}-%`;
  let allSales = [];
  const [users, goalRows, teamRows, entryRows, sales, chRows, recRows, churnRows, meetings, salRows] = await Promise.all([
    query('SELECT id, name, role, funcs, channels, photo, photo_pos FROM users WHERE active AND role <> \'dev\' ORDER BY sort, id'),
    query('SELECT user_id, metric, value FROM goals WHERE month=$1', [month]),
    query('SELECT faturamento, vendas, noshow_max FROM team_goals WHERE month=$1', [month]),
    query('SELECT * FROM entries WHERE date LIKE $1', [like]),
    query('SELECT * FROM sales WHERE date LIKE $1 ORDER BY date DESC, id DESC', [like]).then((r) => { allSales = r; return r.filter((s) => !s.canceled); }),
    query('SELECT * FROM channel_entries WHERE date LIKE $1', [like]),
    query('SELECT * FROM sheet_recs WHERE date LIKE $1', [like]).catch(() => []),
    query('SELECT * FROM sheet_churn WHERE date LIKE $1 ORDER BY date', [like]).catch(() => []),
    query('SELECT * FROM sheet_meetings WHERE tab=$1 ORDER BY date, id', [month]).catch(() => []),
    query('SELECT * FROM sheet_sal WHERE date LIKE $1', [like]).catch(() => []),
  ]);

  const goals = {};
  for (const g of goalRows) (goals[g.user_id] ||= {})[g.metric] = Number(g.value);

  const zero = () => Object.fromEntries(FIELDS.map((f) => [f, 0]));
  const byUser = {};
  const byDay = {};
  const team = zero();
  for (const e of entryRows) {
    const u = (byUser[e.user_id] ||= zero());
    const d = (byDay[e.date] ||= { ...zero(), faturamento: 0, vendas: 0 });
    for (const f of FIELDS) {
      u[f] += e[f]; d[f] += e[f]; team[f] += e[f];
    }
  }

  // Recomendações da planilha do closer: quando a pessoa tem recomendações na planilha no mês,
  // elas substituem as lançadas à mão (para não contar duas vezes).
  const recUsers = new Set(recRows.map((r) => r.user_id));
  for (const e of entryRows) if (recUsers.has(e.user_id) && e.recomendacoes) {
    byUser[e.user_id].recomendacoes -= e.recomendacoes; byDay[e.date].recomendacoes -= e.recomendacoes; team.recomendacoes -= e.recomendacoes;
  }
  for (const r of recRows) {
    const u = (byUser[r.user_id] ||= zero());
    const d = (byDay[r.date] ||= { ...zero(), faturamento: 0, vendas: 0 });
    u.recomendacoes += r.n; d.recomendacoes += r.n; team.recomendacoes += r.n;
  }

  // Reuniões que a gerente realiza como closer já estão no realizado da pré-venda: não somar duas vezes no time.
  for (const u of users) if (u.role === 'gerente' && byUser[u.id]) team.rr -= byUser[u.id].rr;
  team.faturamento = 0; team.vendas = 0; team.booking = 0; team.bookingOT = 0; team.caixa = 0;
  for (const u of users) Object.assign((byUser[u.id] ||= zero()), { faturamento: 0, vendas: 0 });
  for (const s of sales) {
    const v = Number(s.value);
    team.faturamento += v; team.vendas += 1; team.caixa += Number(s.one_time || 0); team.booking += booking(s); team.bookingOT += Number(s.recurring || 0) * (s.months || 0) + Number(s.one_time || 0);
    const d = (byDay[s.date] ||= { ...zero(), faturamento: 0, vendas: 0 });
    d.faturamento += v; d.vendas += 1;
    for (const id of new Set([s.closer_id, s.sdr_id].filter(Boolean))) {
      if (byUser[id]) { byUser[id].faturamento += v; byUser[id].vendas += 1; }
    }
  }

  // Meta do time: atividades = soma das metas individuais; faturamento/vendas/no-show = meta do time.
  const teamGoal = Object.fromEntries(FIELDS.map((f) => [f, 0]));
  for (const g of goalRows) if (g.metric in teamGoal) teamGoal[g.metric] += Number(g.value);
  const tg = teamRows[0];
  teamGoal.faturamento = tg ? Number(tg.faturamento) : 0;
  teamGoal.vendas = tg ? Number(tg.vendas) : 0;
  teamGoal.noshow_max = tg ? Number(tg.noshow_max) : 15;

  // Cancelamentos: os da planilha (Churn) + vendas marcadas como canceladas no BI.
  const nk = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const inSheet = new Set(churnRows.map((c) => nk(c.client)));
  const churn = [...churnRows, ...allSales.filter((s) => s.canceled && !inSheet.has(nk(s.client))).map((s) => ({ client: s.client, closer_id: s.closer_id, date: s.date, recurring: Number(s.recurring || 0), one_time: Number(s.one_time || 0), booking: booking(s) }))];
  // SAL do closer vindo da Base de Negociações (reunião acontecida), por pessoa e por dia.
  // Só vale de dezembro/2026 em diante (antes, o SAL do closer continua vindo da pré-vendas).
  const sal = { has: month >= '2026-12' && salRows.length > 0, byUser: {}, byDay: {}, byUserDay: {} };
  for (const r of salRows) {
    sal.byUser[r.user_id] = (sal.byUser[r.user_id] || 0) + r.n;
    sal.byDay[r.date] = (sal.byDay[r.date] || 0) + r.n;
    sal.byUserDay[`${r.user_id}|${r.date}`] = r.n;
  }
  // No Dash Geral, o SAL do time (CR3/CR4) passa a ser o total de reuniões acontecidas da Base de Negociações.
  if (sal.has) team.rr = Object.values(sal.byUser).reduce((a, n) => a + n, 0);
  return { meetings, churn, sal, users, goals, byUser, byDay, team, teamGoal, sales, entries: entryRows, chEntries: chRows.filter((r) => users.some((u) => u.id === r.user_id)), hasTeamGoal: !!tg };
}

export const noshowRate = (o) => (o.rr + o.noshow ? o.noshow / (o.rr + o.noshow) : 0);

// Pipeline: oportunidades abertas + fechadas no mês, e o forecast ponderado do mês.
export async function loadPipeline(month) {
  const { STAGE, dealM1 } = await import('./calc');
  const like = `${month}-%`;
  const [open, closed] = await Promise.all([
    query("SELECT * FROM deals WHERE stage NOT IN ('ganho','perdido') ORDER BY expected_date NULLS LAST, id"),
    query("SELECT * FROM deals WHERE stage IN ('ganho','perdido') AND closed_date LIKE $1 ORDER BY closed_date DESC, id DESC", [like]),
  ]);
  const monthEnd = `${month}-31`;
  // Entra no forecast do mês o que tem previsão até o fim do mês (inclui atrasadas).
  const inMonth = open.filter((d) => d.expected_date && d.expected_date <= monthEnd);
  const weighted = inMonth.reduce((s, d) => s + dealM1(d) * (STAGE[d.stage]?.prob || 0), 0);
  const gross = inMonth.reduce((s, d) => s + dealM1(d), 0);
  const won = closed.filter((d) => d.stage === 'ganho');
  const lost = closed.filter((d) => d.stage === 'perdido');
  const reasons = {};
  for (const d of lost) reasons[d.lost_reason || 'Outro'] = (reasons[d.lost_reason || 'Outro'] || 0) + 1;
  return {
    open, closed, won, lost, inMonth, weighted, gross,
    openTotal: open.reduce((s, d) => s + dealM1(d), 0),
    winRate: won.length + lost.length ? won.length / (won.length + lost.length) : null,
    reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]),
  };
}

// Ciclo de venda (reunião realizada → fechamento), em dias corridos.
export function cycleStats(sales) {
  const days = sales.filter((s) => s.rr_date && s.rr_date <= s.date)
    .map((s) => Math.round((Date.parse(s.date) - Date.parse(s.rr_date)) / 86400000));
  if (!days.length) return { avg: null, n: 0, median: null };
  const sorted = [...days].sort((a, b) => a - b);
  return { avg: days.reduce((a, b) => a + b, 0) / days.length, n: days.length, median: sorted[Math.floor(sorted.length / 2)] };
}
