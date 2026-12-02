'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { query } from '@/lib/db';
import { checkPassword, endSession, hashPassword, requireAdmin, requireUser, startSession } from '@/lib/auth';
import { CHANNELS, CHANNEL_FIELDS, NO_CHANNEL, ENTRY_FIELDS, GOAL_METRICS, LOST_REASONS, ROLES, STAGE, shiftMonth, todayBR, validMonth } from '@/lib/calc';

const int = (v) => Math.max(0, parseInt(v, 10) || 0);
const money = (v) => {
  const s = String(v || '').replace(/[^\d,.-]/g, '');
  // aceita "25.000,50", "25.000" (milhar com ponto) e "25000.50"
  const n = s.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  return isFinite(n) ? n : 0;
};
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

export async function login(_, form) {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const [u] = await query('SELECT id, pass FROM users WHERE LOWER(email)=$1 AND active', [email]);
  if (!u || !checkPassword(String(form.get('password') || ''), u.pass)) return { error: 'E-mail ou senha inválidos.' };
  await startSession(u.id);
  redirect('/');
}

export async function logout() {
  await endSession();
  redirect('/login');
}

// Primeiro acesso: define login de um administrador quando ninguém tem senha.
export async function setup(_, form) {
  const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM users WHERE pass IS NOT NULL');
  if (n > 0) redirect('/login');
  const id = Number(form.get('user_id'));
  const email = String(form.get('email') || '').trim().toLowerCase();
  const pw = String(form.get('password') || '');
  if (!email.includes('@') || pw.length < 6) return { error: 'Informe um e-mail válido e senha com 6+ caracteres.' };
  await query('UPDATE users SET email=$1, pass=$2, is_admin=TRUE WHERE id=$3', [email, hashPassword(pw), id]);
  await startSession(id);
  redirect('/');
}

export async function saveEntry(form) {
  const me = await requireUser();
  const userId = me.is_admin ? Number(form.get('user_id')) || me.id : me.id;
  const date = String(form.get('date'));
  if (!isDate(date)) throw new Error('Data inválida');
  // Lançamento por canal: o total da pessoa em leads/SQL/marcadas/realizadas/no-show é a soma das linhas.
  const chRows = form.getAll('ch_name').map((c, i) => ({ c: String(c), v: Object.fromEntries(CHANNEL_FIELDS.map(([k]) => [k, int(form.get(`ch_${i}_${k}`))])) }))
    .filter((r) => r.c === NO_CHANNEL || CHANNELS.some((x) => x.name === r.c));
  const chNames = chRows.map((r) => r.c);
  const sums = chNames.length ? Object.fromEntries(CHANNEL_FIELDS.map(([k]) => [k, chRows.reduce((a, r) => a + r.v[k], 0)])) : {};
  const vals = ENTRY_FIELDS.map(([k]) => (k in sums ? sums[k] : int(form.get(k))));
  const cols = ENTRY_FIELDS.map(([k]) => k);
  if (chNames.length) {
    await query('DELETE FROM channel_entries WHERE user_id=$1 AND date=$2', [userId, date]);
    for (const r of chRows) {
      if (!CHANNEL_FIELDS.some(([k]) => r.v[k])) continue;
      await query(`INSERT INTO channel_entries (user_id, date, channel, ${CHANNEL_FIELDS.map(([k]) => k).join(',')}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [userId, date, r.c, ...CHANNEL_FIELDS.map(([k]) => r.v[k])]);
    }
  }
  const note = String(form.get('note') || '').trim().slice(0, 500) || null;
  await query(
    `INSERT INTO entries (user_id, date, ${cols.join(',')}, note, updated_by, updated_at)
     VALUES ($1,$2,${cols.map((_, i) => `$${i + 3}`).join(',')},$${cols.length + 3},$${cols.length + 4},NOW())
     ON CONFLICT (user_id, date) DO UPDATE SET ${cols.map((c) => `${c}=EXCLUDED.${c}`).join(',')},
     note=EXCLUDED.note, updated_by=EXCLUDED.updated_by, updated_at=NOW()`,
    [userId, date, ...vals, note, me.id]
  );
  revalidatePath('/', 'layout');
  redirect(`/lancar?date=${date}&user=${userId}&ok=1`);
}

export async function addSale(form) {
  const me = await requireUser();
  const id = Number(form.get('id')) || null;
  const date = String(form.get('date'));
  const client = String(form.get('client') || '').trim();
  const recurring = money(form.get('recurring'));
  const oneTime = money(form.get('one_time'));
  const months = [1, 6, 12].includes(Number(form.get('months'))) ? Number(form.get('months')) : null;
  const rrDate = isDate(String(form.get('rr_date'))) ? String(form.get('rr_date')) : null;
  // M1 = o que entra no caixa no mês: 1ª mensalidade + one time.
  const value = recurring + oneTime;
  const channel = String(form.get('channel'));
  if (!isDate(date) || !client || value <= 0 || (recurring > 0 && !months) || !CHANNELS.some((c) => c.name === channel)) {
    redirect(`/vendas?month=${isDate(date) ? date.slice(0, 7) : ''}&err=1${id ? `&edit=${id}` : ''}`);
  }
  let sdr = Number(form.get('sdr_id')) || null;
  if (!sdr) {
    const users = await query('SELECT id, channels FROM users WHERE active AND role <> \'dev\' ORDER BY sort');
    sdr = users.find((u) => u.channels.split(',').includes(channel))?.id || null;
  }
  const closer = Number(form.get('closer_id')) || me.id;
  if (id) {
    const [s] = await query('SELECT created_by FROM sales WHERE id=$1', [id]);
    if (!s || !(me.is_admin || s.created_by === me.id)) redirect('/vendas');
    await query(`UPDATE sales SET date=$1, client=$2, value=$3, recurring=$4, one_time=$5, months=$6, channel=$7, closer_id=$8, sdr_id=$9, rr_date=$10 WHERE id=$11`,
      [date, client, value, recurring, oneTime, months, channel, closer, sdr, rrDate, id]);
  } else {
    await query(`INSERT INTO sales (date, client, value, recurring, one_time, months, channel, closer_id, sdr_id, rr_date, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [date, client, value, recurring, oneTime, months, channel, closer, sdr, rrDate, me.id]);
  }
  revalidatePath('/', 'layout');
  redirect(`/vendas?month=${date.slice(0, 7)}&ok=${id ? 'edit' : '1'}`);
}

export async function toggleCancelSale(form) {
  const me = await requireUser();
  const id = Number(form.get('id'));
  const [s] = await query('SELECT created_by, date FROM sales WHERE id=$1', [id]);
  if (s && (me.is_admin || s.created_by === me.id)) await query('UPDATE sales SET canceled = NOT canceled WHERE id=$1', [id]);
  revalidatePath('/', 'layout');
  redirect(`/vendas?month=${s ? s.date.slice(0, 7) : ''}`);
}

export async function deleteSale(form) {
  const me = await requireUser();
  const id = Number(form.get('id'));
  const [s] = await query('SELECT created_by, date FROM sales WHERE id=$1', [id]);
  if (s && (me.is_admin || s.created_by === me.id)) {
    await query('DELETE FROM sales WHERE id=$1', [id]);
    // Se veio do pipeline, a oportunidade volta para "contrato enviado".
    await query("UPDATE deals SET stage='contrato', sale_id=NULL, closed_date=NULL WHERE sale_id=$1", [id]);
  }
  revalidatePath('/', 'layout');
  redirect(`/vendas?month=${s ? s.date.slice(0, 7) : ''}`);
}

export async function saveGoals(form) {
  await requireAdmin();
  const month = validMonth(String(form.get('month')));
  const users = await query('SELECT id FROM users');
  for (const u of users) {
    for (const [m] of GOAL_METRICS) {
      const raw = form.get(`g_${u.id}_${m}`);
      if (raw == null) continue;
      const v = money(raw);
      if (String(raw).trim() === '' || v === 0) {
        await query('DELETE FROM goals WHERE month=$1 AND user_id=$2 AND metric=$3', [month, u.id, m]);
      } else {
        await query(`INSERT INTO goals (month, user_id, metric, value) VALUES ($1,$2,$3,$4)
          ON CONFLICT (month, user_id, metric) DO UPDATE SET value=EXCLUDED.value`, [month, u.id, m, v]);
      }
    }
  }
  await query(`INSERT INTO team_goals (month, faturamento, vendas, noshow_max) VALUES ($1,$2,$3,$4)
    ON CONFLICT (month) DO UPDATE SET faturamento=EXCLUDED.faturamento, vendas=EXCLUDED.vendas, noshow_max=EXCLUDED.noshow_max`,
    [month, money(form.get('team_faturamento')), int(form.get('team_vendas')), money(form.get('team_noshow')) || 15]);
  revalidatePath('/', 'layout');
  redirect(`/admin?month=${month}&ok=metas`);
}

export async function copyGoals(form) {
  await requireAdmin();
  const month = validMonth(String(form.get('month')));
  const prev = shiftMonth(month, -1);
  await query(`INSERT INTO goals (month, user_id, metric, value) SELECT $1, user_id, metric, value FROM goals WHERE month=$2
    ON CONFLICT DO NOTHING`, [month, prev]);
  await query(`INSERT INTO team_goals (month, faturamento, vendas, noshow_max) SELECT $1, faturamento, vendas, noshow_max
    FROM team_goals WHERE month=$2 ON CONFLICT DO NOTHING`, [month, prev]);
  revalidatePath('/', 'layout');
  redirect(`/admin?month=${month}&ok=copia`);
}

export async function saveUser(form) {
  await requireAdmin();
  const id = Number(form.get('id')) || null;
  const name = String(form.get('name') || '').trim();
  const emailRaw = String(form.get('email') || '').trim().toLowerCase();
  const email = emailRaw || null;
  // Funções marcadas (closer / pré-vendas / desenvolvedor). O "role" interno segue derivado delas:
  // quem não é closer nem pré-vendas sai das métricas de vendas (dev).
  const funcs = form.getAll('funcs').filter((f) => ['closer', 'pre', 'dev'].includes(f));
  const [prev] = id ? await query('SELECT role FROM users WHERE id=$1', [id]) : [];
  const role = funcs.includes('pre') ? (['sdr', 'bdr', 'gerente'].includes(prev?.role) ? prev.role : 'sdr')
    : funcs.includes('closer') ? 'closer' : 'dev';
  const channels = form.getAll('channels').join(',');
  const isAdmin = form.getAll('funcs').includes('admin');
  const photoRaw = String(form.get('photo') || '');
  const photo = photoRaw.startsWith('data:image/') && photoRaw.length < 3500000 ? photoRaw : null;
  const photoPos = /^[\d.]+ [\d.]+ [\d.]+$/.test(String(form.get('photo_pos') || '')) ? String(form.get('photo_pos')) : '50 50 1';
  const active = form.get('active') === 'on';
  const pw = String(form.get('password') || '');
  if (!name || !(role in ROLES)) redirect('/usuarios?err=usuario');
  if (email) {
    const [dup] = await query('SELECT id FROM users WHERE LOWER(email)=$1 AND id IS DISTINCT FROM $2', [email, id]);
    if (dup) redirect(`/usuarios?err=email&who=${encodeURIComponent(name)}#usuarios`);
  }
  let uid = id;
  if (id) {
    await query('UPDATE users SET name=$1, email=$2, role=$3, channels=$4, is_admin=$5, active=$6, funcs=$8, photo=$9, photo_pos=$10 WHERE id=$7',
      [name, email, role, channels, isAdmin, active, id, funcs.join(','), photo, photoPos]);
  } else {
    const [{ n }] = await query('SELECT COALESCE(MAX(sort),0)+1 AS n FROM users');
    const [r] = await query('INSERT INTO users (name, email, role, channels, is_admin, active, sort, funcs, photo, photo_pos) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',
      [name, email, role, channels, isAdmin, active, n, funcs.join(','), photo, photoPos]);
    uid = r.id;
  }
  if (pw) {
    if (pw.length < 6) redirect(`/usuarios?err=senha&who=${encodeURIComponent(name)}#usuarios`);
    await query('UPDATE users SET pass=$1 WHERE id=$2', [hashPassword(pw), uid]);
  }
  revalidatePath('/', 'layout');
  redirect(`/usuarios?ok=usuario&who=${encodeURIComponent(name)}${pw ? '&pw=1' : ''}#usuarios`);
}

export async function changeOwnPassword(form) {
  const me = await requireUser();
  const pw = String(form.get('password') || '');
  if (pw.length < 6) redirect('/conta?err=1');
  await query('UPDATE users SET pass=$1 WHERE id=$2', [hashPassword(pw), me.id]);
  redirect('/conta?ok=1');
}

// ---------- Pipeline ----------
const backTo = (form, extra = '') => `/pipeline?month=${validMonth(String(form.get('back') || ''))}${extra}`;

export async function saveDeal(form) {
  const me = await requireUser();
  const id = Number(form.get('id')) || null;
  const client = String(form.get('client') || '').trim();
  const recurring = money(form.get('recurring'));
  const oneTime = money(form.get('one_time'));
  const months = [1, 6, 12].includes(Number(form.get('months'))) ? Number(form.get('months')) : null;
  const channel = String(form.get('channel'));
  const stage = String(form.get('stage'));
  const rrDate = isDate(String(form.get('rr_date'))) ? String(form.get('rr_date')) : null;
  const expected = isDate(String(form.get('expected_date'))) ? String(form.get('expected_date')) : null;
  const notes = String(form.get('notes') || '').trim().slice(0, 1000) || null;
  if (!client || !STAGE[stage] || !CHANNELS.some((c) => c.name === channel) || recurring + oneTime <= 0 || !expected) {
    redirect(backTo(form, `&err=deal${id ? `&edit=${id}` : ''}`));
  }
  let sdr = Number(form.get('sdr_id')) || null;
  if (!sdr) {
    const users = await query('SELECT id, channels FROM users WHERE active AND role <> \'dev\' ORDER BY sort');
    sdr = users.find((u) => u.channels.split(',').includes(channel))?.id || null;
  }
  const closer = Number(form.get('closer_id')) || me.id;
  const vals = [client, recurring, oneTime, months, channel, sdr, closer, stage, rrDate, expected, notes];
  if (id) {
    await query(`UPDATE deals SET client=$1, recurring=$2, one_time=$3, months=$4, channel=$5, sdr_id=$6, closer_id=$7, stage=$8,
      rr_date=$9, expected_date=$10, notes=$11, lost_reason=NULL, closed_date=NULL, updated_at=NOW() WHERE id=$12 AND sale_id IS NULL`, [...vals, id]);
  } else {
    await query(`INSERT INTO deals (client, recurring, one_time, months, channel, sdr_id, closer_id, stage, rr_date, expected_date, notes, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [...vals, me.id]);
  }
  revalidatePath('/', 'layout');
  redirect(backTo(form, `&ok=${id ? 'edit' : 'novo'}`));
}

export async function moveDeal(form) {
  await requireUser();
  const stage = String(form.get('stage'));
  if (STAGE[stage]) await query('UPDATE deals SET stage=$1, updated_at=NOW() WHERE id=$2 AND sale_id IS NULL', [stage, Number(form.get('id'))]);
  revalidatePath('/', 'layout');
  redirect(backTo(form));
}

// Ganho: vira venda automaticamente (com a data da reunião, para o ciclo de venda).
export async function winDeal(form) {
  const me = await requireUser();
  const id = Number(form.get('id'));
  const date = isDate(String(form.get('date'))) ? String(form.get('date')) : todayBR();
  const [d] = await query('SELECT * FROM deals WHERE id=$1 AND sale_id IS NULL', [id]);
  if (!d) redirect(backTo(form));
  if (Number(d.recurring) > 0 && !d.months) redirect(backTo(form, `&err=meses&edit=${id}`));
  const [s] = await query(`INSERT INTO sales (date, client, value, recurring, one_time, months, channel, closer_id, sdr_id, rr_date, deal_id, created_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [date, d.client, Number(d.recurring) + Number(d.one_time), d.recurring, d.one_time, d.months, d.channel, d.closer_id, d.sdr_id, d.rr_date, id, me.id]);
  await query("UPDATE deals SET stage='ganho', closed_date=$1, sale_id=$2, updated_at=NOW() WHERE id=$3", [date, s.id, id]);
  revalidatePath('/', 'layout');
  redirect(backTo(form, '&ok=ganho'));
}

export async function loseDeal(form) {
  await requireUser();
  const reason = String(form.get('reason'));
  if (!LOST_REASONS.includes(reason)) redirect(backTo(form, '&err=motivo'));
  await query("UPDATE deals SET stage='perdido', lost_reason=$1, closed_date=$2, updated_at=NOW() WHERE id=$3 AND sale_id IS NULL",
    [reason, todayBR(), Number(form.get('id'))]);
  revalidatePath('/', 'layout');
  redirect(backTo(form, '&ok=perdido'));
}

export async function removeDeal(form) {
  const me = await requireUser();
  const id = Number(form.get('id'));
  const [d] = await query('SELECT created_by FROM deals WHERE id=$1 AND sale_id IS NULL', [id]);
  if (d && (me.is_admin || d.created_by === me.id)) await query('DELETE FROM deals WHERE id=$1', [id]);
  revalidatePath('/', 'layout');
  redirect(backTo(form));
}

// Redefinição de senha por link de uso único (o token só existe no link; no banco fica o hash).
export async function resetPassword(form) {
  const crypto = await import('node:crypto');
  const token = String(form.get('token') || '');
  const pw = String(form.get('password') || '');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const [t] = await query('SELECT user_id FROM reset_tokens WHERE token_hash=$1 AND NOT used AND expires_at > NOW()', [hash]);
  if (!t) redirect(`/redefinir?token=${encodeURIComponent(token)}`);
  if (pw.length < 6 || pw !== String(form.get('confirm') || '')) redirect(`/redefinir?token=${encodeURIComponent(token)}&err=1`);
  await query('UPDATE users SET pass=$1 WHERE id=$2', [hashPassword(pw), t.user_id]);
  await query('UPDATE reset_tokens SET used=TRUE WHERE user_id=$1', [t.user_id]);
  await startSession(t.user_id);
  redirect('/');
}

// ---------- Só administradores (Jhonata e Bruna) ----------
// Apaga todos os lançamentos diários do mês. Exige digitar RESETAR para confirmar.
export async function resetMonth(form) {
  await requireAdmin();
  const month = validMonth(String(form.get('month')));
  if (String(form.get('confirm') || '').trim().toUpperCase() !== 'RESETAR') redirect(`/historico?month=${month}&err=confirm`);
  const userId = Number(form.get('user_id')) || null;
  if (userId) await query('DELETE FROM entries WHERE date LIKE $1 AND user_id=$2', [`${month}-%`, userId]);
  else await query('DELETE FROM entries WHERE date LIKE $1', [`${month}-%`]);
  revalidatePath('/', 'layout');
  redirect(`/historico?month=${month}&ok=reset`);
}

// Lança o mês inteiro de uma pessoa de uma vez (grade dia × métrica). Linha toda vazia = dia sem lançamento.
export async function saveBulk(form) {
  const me = await requireAdmin();
  const month = validMonth(String(form.get('month')));
  const userId = Number(form.get('user_id'));
  const days = form.getAll('day').map(String).filter((d) => isDate(d) && d.startsWith(month));
  const cols = ENTRY_FIELDS.map(([k]) => k);
  let saved = 0, cleared = 0;
  for (const day of days) {
    const raw = cols.map((c) => String(form.get(`${day}_${c}`) ?? '').trim());
    if (raw.every((v) => v === '')) {
      await query('DELETE FROM entries WHERE user_id=$1 AND date=$2', [userId, day]);
      cleared++;
      continue;
    }
    const vals = raw.map(int);
    await query(
      `INSERT INTO entries (user_id, date, ${cols.join(',')}, updated_by, updated_at)
       VALUES ($1,$2,${cols.map((_, i) => `$${i + 3}`).join(',')},$${cols.length + 3},NOW())
       ON CONFLICT (user_id, date) DO UPDATE SET ${cols.map((c) => `${c}=EXCLUDED.${c}`).join(',')},
       updated_by=EXCLUDED.updated_by, updated_at=NOW()`,
      [userId, day, ...vals, me.id]
    );
    saved++;
  }
  revalidatePath('/', 'layout');
  redirect(`/historico/lote?month=${month}&user=${userId}&ok=${saved}`);
}

export async function syncSheets(form) {
  await requireAdmin();
  const month = validMonth(form.get('month'));
  const { syncMonth } = await import('@/lib/sheets');
  await syncMonth(month, { force: true });
  revalidatePath('/', 'layout');
  redirect(`/admin?month=${month}&sync=1`);
}
