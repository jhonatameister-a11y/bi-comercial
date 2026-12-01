import { currentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { ENTRY_FIELDS, STAGE, booking, dealM1, validMonth } from '@/lib/calc';

export const dynamic = 'force-dynamic';

// CSV no padrão do Excel brasileiro: separador ";", vírgula decimal e BOM para acentos.
const cell = (v) => {
  if (v == null) return '';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (head, rows) => '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');

export async function GET(req) {
  const me = await currentUser();
  if (!me) return new Response('Faça login', { status: 401 });
  const url = new URL(req.url);
  const month = validMonth(url.searchParams.get('month'));
  const type = url.searchParams.get('type');
  const users = await query('SELECT id, name FROM users');
  const name = (id) => users.find((u) => u.id === id)?.name || '';
  let body;

  if (type === 'vendas') {
    const rows = await query('SELECT * FROM sales WHERE date LIKE $1 ORDER BY date, id', [`${month}-%`]);
    body = csv(['Data', 'Cliente', 'Canal', 'Pré-venda', 'Closer', 'Recorrente', 'One time', 'Contrato (meses)', 'Booking', 'M1', 'Reunião realizada'],
      rows.map((s) => [s.date, s.client, s.channel, name(s.sdr_id), name(s.closer_id), Number(s.recurring ?? s.value), Number(s.one_time || 0), s.months, booking(s), Number(s.value), s.rr_date]));
  } else if (type === 'lancamentos') {
    const rows = await query('SELECT * FROM entries WHERE date LIKE $1 ORDER BY date, user_id', [`${month}-%`]);
    body = csv(['Data', 'Pessoa', ...ENTRY_FIELDS.map(([, l]) => l), 'Observação'],
      rows.map((e) => [e.date, name(e.user_id), ...ENTRY_FIELDS.map(([k]) => e[k]), e.note]));
  } else if (type === 'pipeline') {
    const rows = await query(`SELECT * FROM deals WHERE stage NOT IN ('ganho','perdido') OR closed_date LIKE $1 ORDER BY id`, [`${month}-%`]);
    const label = (d) => STAGE[d.stage]?.label || (d.stage === 'ganho' ? 'Ganho' : 'Perdido');
    body = csv(['Cliente', 'Canal', 'Pré-venda', 'Closer', 'Etapa', 'Probabilidade', 'Recorrente', 'One time', 'Contrato (meses)', 'M1', 'Reunião realizada', 'Previsão', 'Fechada em', 'Motivo da perda', 'Observações'],
      rows.map((d) => [d.client, d.channel, name(d.sdr_id), name(d.closer_id), label(d), STAGE[d.stage]?.prob ?? '', Number(d.recurring), Number(d.one_time), d.months, dealM1(d), d.rr_date, d.expected_date, d.closed_date, d.lost_reason, d.notes]));
  } else {
    return new Response('Tipo inválido', { status: 400 });
  }
  return new Response(body, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${type}-${month}.csv"` },
  });
}
