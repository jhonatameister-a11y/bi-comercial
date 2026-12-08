export const ROLES = { gerente: 'Gerente', closer: 'Closer', sdr: 'SDR', bdr: 'BDR', dev: 'Desenvolvedor' };

// Canais: origem (Lead Broker / Black Box / Outbound) e sub-origem. "name" é o que fica gravado.
const NETWORKS = ['Facebook', 'Instagram', 'Google', 'TikTok', 'LinkedIn'];
export const CHANNELS = [
  ...NETWORKS.map((n) => ({ name: `Lead Broker · ${n}`, group: 'Inbound', origem: 'Lead Broker', sub: n })),
  ...NETWORKS.map((n) => ({ name: `Black Box · ${n}`, group: 'Inbound', origem: 'Black Box', sub: n })),
  ...['Prospecção ativa', 'Recomendações closer', 'Recomendações base', 'Sofia SDR I.A', 'Recovery', 'Reativação', 'Indicação']
    .map((n) => ({ name: n, group: 'Outbound', origem: 'Outbound', sub: n })),
];
export const NO_CHANNEL = 'Sem canal';
export const ORIGENS = ['Lead Broker', 'Black Box', 'Outbound'];
// Funil lançado por canal no "Lançar dia" (o total da pessoa é a soma dos canais).
export const CHANNEL_FIELDS = [['leads', 'Leads'], ['mql', 'SQL'], ['rm', 'Marcadas'], ['rr', 'Realizadas'], ['noshow', 'No-show']];

// Métricas lançadas no dia a dia.
export const ENTRY_FIELDS = [
  ['leads', 'Leads recebidos'],
  ['mql', 'SQL (leads qualificados)'],
  ['ligacoes', 'Ligações'],
  ['conexoes', 'Conexões'],
  ['rm', 'Reuniões marcadas'],
  ['rr', 'Reuniões realizadas'],
  ['noshow', 'No-show'],
  ['remarcados', 'No-show remarcados'],
  ['propostas', 'Propostas enviadas'],
  ['recomendacoes', 'Recomendações'],
];

// Quais metas aparecem para cada função na aba Metas.
export const GOALS_BY_FUNC = {
  closer: ['faturamento', 'vendas', 'ticket', 'recomendacoes'],
  pre: ['leads', 'mql', 'ligacoes', 'conexoes', 'rm', 'rr', 'noshow'],
};
export const GOAL_LABEL = { leads: 'Leads abertos', rm: 'Reunião marcada', rr: 'Reunião realizada', noshow: 'No-show (máx.)' };

// Métricas que podem ter meta individual.
export const GOAL_METRICS = [
  ['faturamento', 'Faturamento M1'],
  ['vendas', 'Vendas'],
  ['leads', 'Leads'],
  ['mql', 'SQL (qualificados)'],
  ['ligacoes', 'Ligações'],
  ['conexoes', 'Conexões'],
  ['rm', 'Reuniões marcadas'],
  ['rr', 'Reuniões realizadas'],
  ['propostas', 'Propostas'],
  ['recomendacoes', 'Recomendações'],
  ['ticket', 'Ticket médio'],
  ['noshow', 'No-show (máx.)'],
];

// Feriados nacionais (dias úteis = seg–sex fora desta lista).
const HOLIDAYS = new Set([
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-05-01', '2026-06-04',
  '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
  '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-26', '2027-04-21', '2027-05-01', '2027-05-27',
  '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25',
  '2028-01-01', '2028-02-28', '2028-02-29', '2028-04-14', '2028-04-21', '2028-05-01', '2028-06-15',
  '2028-09-07', '2028-10-12', '2028-11-02', '2028-11-15', '2028-11-20', '2028-12-25',
]);

export function todayBR() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function businessDays(month) {
  const [y, m] = month.split('-').map(Number);
  const days = [];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= last; d++) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const iso = dt.toISOString().slice(0, 10);
    const wd = dt.getUTCDay();
    if (wd !== 0 && wd !== 6 && !HOLIDAYS.has(iso)) days.push(iso);
  }
  return days;
}

// Dias úteis do mês até hoje (inclusive).
export function calendar(month) {
  const days = businessDays(month);
  const today = todayBR();
  const elapsed = days.filter((d) => d <= today).length;
  return { days, total: days.length, elapsed, remaining: days.length - elapsed };
}

export function pace(goal, real, cal) {
  const { total, elapsed, remaining } = cal;
  const ideal = total ? (goal * elapsed) / total : 0;
  const projection = elapsed ? (real / elapsed) * total : 0;
  return {
    goal, real, ideal, projection,
    pct: goal ? real / goal : null,
    pacePct: ideal ? real / ideal : null,
    projPct: goal ? projection / goal : null,
    perDay: remaining > 0 ? Math.max(goal - real, 0) / remaining : 0,
    perDayNow: elapsed ? real / elapsed : 0,
  };
}

export const brl = (v) => Math.trunc((v || 0) + 1e-9).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
// Abrevia em milhares cortando (não arredondando) a casa decimal: 11.879,01 → R$ 11,8k.
export const brlK = (v) => (Math.abs(v) >= 1000 ? `R$ ${(Math.trunc(v / 100 + 1e-9) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : brl(v));
export const num = (v, d = 0) => (v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
export const pctf = (v) => (v == null || !isFinite(v) ? '—' : `${Math.round(v * 100)}%`);

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  const s = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export const validMonth = (m) => (/^\d{4}-\d{2}$/.test(m || '') ? m : todayBR().slice(0, 7));

// Caixa M1 = o que entrou de fato no caixa. Vendas da planilha trazem "RECEBIDO CAIXA M1" (cash);
// sem esse valor (vendas manuais ou meses antigos), vale o one time lançado.
export const caixa = (s) => (s.cash != null ? Number(s.cash) : Number(s.one_time || 0));

// Booking = recorrente × meses de contrato (vendas antigas, sem contrato, contam o valor lançado).
export const booking = (s) => (s.months ? Number(s.recurring || 0) * s.months : Number(s.value || 0));

// Pipeline: etapas abertas com probabilidade de fechamento (forecast ponderado).
export const STAGES = [
  { key: 'reuniao', label: 'Reunião realizada', prob: 0.2 },
  { key: 'proposta', label: 'Proposta enviada', prob: 0.4 },
  { key: 'negociacao', label: 'Negociação', prob: 0.6 },
  { key: 'contrato', label: 'Contrato enviado', prob: 0.85 },
];
export const STAGE = Object.fromEntries(STAGES.map((s) => [s.key, s]));
export const LOST_REASONS = ['Preço', 'Timing / não é o momento', 'Fechou com concorrente', 'Sem fit / perfil', 'Sem budget', 'Sumiu / sem resposta', 'Outro'];
export const dealM1 = (d) => Number(d.recurring || 0) + Number(d.one_time || 0);

// Dias corridos entre duas datas ISO.
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

// Semana (seg–dom) que contém a data, e os dias úteis dela dentro do mês.
export function weekOf(month, date) {
  const dt = new Date(Date.parse(date));
  const wd = (dt.getUTCDay() + 6) % 7;
  const start = addDays(date, -wd), end = addDays(start, 6);
  const days = businessDays(month).filter((d) => d >= start && d <= end);
  return { start, end, days, elapsed: days.filter((d) => d <= date).length };
}

// Último dia útil antes de hoje (para cobrar lançamento).
export function prevBusinessDay(today = todayBR()) {
  let d = addDays(today, -1);
  for (let i = 0; i < 10; i++) {
    const wd = new Date(Date.parse(d)).getUTCDay();
    if (wd !== 0 && wd !== 6 && !HOLIDAYS.has(d)) return d;
    d = addDays(d, -1);
  }
  return d;
}
export const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
