// Sincroniza as planilhas Google (pré-vendas e closer) com o BI.
// Lê via export CSV (a planilha precisa estar "qualquer pessoa com o link pode ver").
import { query } from './db';

export const PRE_SHEET = process.env.SHEET_PRE || '1Amd-eCW_1TQ0t_1VZbazpzbJiV9pRnIHLlK7MmyXyAQ';
export const CLOSER_SHEET = process.env.SHEET_CLOSER || '1Yb6soOWPr4gxm3Ac-AzIL1qNUq-UMEwpl8eCDiHWjbk';
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const SAL_DESDE = '2026-12';
// A partir deste mês o Caixa M1 vem da coluna "RECEBIDO CAIXA M1" (o que foi pago de fato).
export const CAIXA_DESDE = '2026-12';
const THROTTLE_MS = 3 * 60 * 1000;

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const int = (v) => { const n = parseInt(String(v).replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : 0; };
const money = (v) => { const n = parseFloat(String(v || '').replace(/[R$\s.]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

// Exporta a aba como CSV "de verdade" (sem o gviz, que apaga textos em colunas numéricas).
// O gid de cada aba vem da página pública da planilha.
async function tabGid(id, sheet) {
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/htmlview`, { cache: 'no-store' });
  const t = await r.text();
  for (const m of t.matchAll(/name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*?gid=(\d+)/g)) {
    const name = JSON.parse(`"${m[1]}"`);
    if (norm(name) === norm(sheet)) return m[2];
  }
  return null;
}

async function fetchTab(id, sheet) {
  const gid = await tabGid(id, sheet);
  if (!gid) throw new Error(`aba "${sheet}" não encontrada`);
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`planilha respondeu ${r.status}`);
  const t = await r.text();
  if (t.trimStart().startsWith('<')) throw new Error('planilha sem acesso público de leitura');
  return parseCSV(t);
}

function userMatcher(users) {
  return (name) => {
    const n = norm(name);
    if (!n) return null;
    return users.find((u) => norm(u.name) === n) || users.find((u) => norm(u.name).split(' ')[0] === n.split(' ')[0]) || null;
  };
}

// Pré-vendas: aba "Dezembro26" — uma linha por dia (coluna A), um bloco de colunas por pessoa.
export async function syncPre(month, users) {
  const [y, m] = month.split('-');
  const tab = `${MESES[+m - 1]}${y.slice(2)}`;
  const rows = await fetchTab(PRE_SHEET, tab);
  const hi = rows.findIndex((r) => r.some((c) => norm(c) === 'rm'));
  if (hi < 0) throw new Error(`aba ${tab} sem cabeçalho RM`);
  const head = rows[hi];
  const find = userMatcher(users);
  const blocks = [];
  head.forEach((c, i) => {
    if (norm(c) !== 'rm') return;
    let end = i; while (end + 1 < head.length && norm(head[end + 1])) end++;
    let name = '';
    for (let r = 0; r < hi && !name; r++) for (let j = i; j <= end && !name; j++) { const t = String(rows[r][j] || '').trim(); if (t && !/^[#\d]/.test(t)) name = t; }
    const cols = [];
    for (let j = i; j <= end; j++) {
      const h = norm(head[j]);
      const f = h === 'rm' ? 'rm' : h === 'rr' ? 'rr' : h === 'ns' ? 'noshow' : h === 'rem' ? 'remarcados'
        : h.startsWith('liga') ? 'ligacoes' : h.startsWith('conex') ? 'conexoes'
        : h.includes('abert') || h.includes('lead') ? 'leads' : null;
      const ch = h.includes('recov') ? 'Recovery' : h.includes('sofia') ? 'Sofia SDR I.A' : 'Sem canal';
      if (f) cols.push({ j, f, ch });
    }
    blocks.push({ name, user: find(name), cols });
  });
  let days = 0;
  const skipped = blocks.filter((b) => !b.user).map((b) => b.name || '(sem nome)');
  for (const r of rows.slice(hi + 1)) {
    const day = parseInt(r[0], 10);
    if (!(day >= 1 && day <= 31) || String(r[0]).trim() !== String(day)) continue;
    const date = `${month}-${String(day).padStart(2, '0')}`;
    for (const b of blocks) {
      if (!b.user) continue;
      if (!b.cols.some((c) => String(r[c.j] || '').trim() !== '')) {
        // Linha vazia na planilha: tira do BI o que a própria planilha tinha gravado nesse dia (lançamento manual fica).
        const gone = await query('DELETE FROM entries WHERE user_id=$1 AND date=$2 AND (updated_by=-1 OR updated_by IS NULL) RETURNING user_id', [b.user.id, date]);
        if (gone.length) await query('DELETE FROM channel_entries WHERE user_id=$1 AND date=$2', [b.user.id, date]);
        continue;
      }
      const v = { leads: 0, ligacoes: 0, conexoes: 0, rm: 0, rr: 0, noshow: 0, remarcados: 0 };
      const ch = {};
      for (const c of b.cols) {
        const n = int(r[c.j]);
        v[c.f] += n;
        if (c.f === 'leads') (ch[c.ch] ||= { leads: 0, rm: 0, rr: 0, noshow: 0 }).leads += n;
      }
      const sc = (ch['Sem canal'] ||= { leads: 0, rm: 0, rr: 0, noshow: 0 });
      sc.rm = v.rm; sc.rr = v.rr; sc.noshow = v.noshow;
      const keys = Object.keys(v);
      // updated_by = -1 marca o dia como vindo da planilha.
      await query(`INSERT INTO entries (user_id, date, ${keys.join(',')}, updated_by) VALUES ($1,$2,${keys.map((_, i) => `$${i + 3}`).join(',')},-1)
        ON CONFLICT (user_id, date) DO UPDATE SET ${keys.map((k) => `${k}=EXCLUDED.${k}`).join(',')}, updated_by=-1`, [b.user.id, date, ...keys.map((k) => v[k])]);
      await query('DELETE FROM channel_entries WHERE user_id=$1 AND date=$2', [b.user.id, date]);
      for (const [name, c] of Object.entries(ch)) {
        if (!c.leads && !c.rm && !c.rr && !c.noshow) continue;
        await query('INSERT INTO channel_entries (user_id, date, channel, leads, mql, rm, rr, noshow) VALUES ($1,$2,$3,$4,0,$5,$6,$7)', [b.user.id, date, name, c.leads, c.rm, c.rr, c.noshow]);
      }
      days++;
    }
  }
  return { tab, days, people: blocks.filter((b) => b.user).map((b) => b.user.name), skipped };
}

// Closer: "Base de Negociações" — cada "Negócio Fechado" com data de assinatura no mês vira venda.
// Não duplica: pula clientes que já têm venda lançada no mês.
export async function syncCloser(month, users) {
  const rows = await fetchTab(CLOSER_SHEET, 'Base de Negociações');
  const hi = rows.findIndex((r) => r.some((c) => norm(c) === 'closer') && r.some((c) => norm(c) === 'lead'));
  if (hi < 0) throw new Error('Base de Negociações sem cabeçalho');
  const H = rows[hi].map(norm);
  // Cabeçalho pela posição padrão da planilha (D=Lead, G=BDR, H=Closer, J=Sub-Fonte, Q=Data reunião, AB=Booking, AC=MRR, AD=One-time, AE=Data assinatura); usa o nome se encontrar.
  const DEF = { lead: 3, bdr: 6, closer: 7, 'sub-fonte': 9, 'reuniao acontecida': 14, 'data da reuniao': 16, booking: 27, mrr: 28, 'one-time': 29, 'data da assinatura': 30 };
  const col = (name) => { const i = H.indexOf(name); return i >= 0 ? i : DEF[name]; };
  const C = {
    lead: col('lead'), bdr: col('bdr'), closer: col('closer'), sub: col('sub-fonte'), data: col('data da assinatura'),
    booking: col('booking'), mrr: col('mrr'), ot: col('one-time'), rdate: col('data da reuniao'), feita: col('reuniao acontecida'),
    recebido: H.indexOf('recebido caixa m1'),
  };
  C.rec = col('recomendacoes') ?? 18;
  if (C.rec == null || C.rec < 0) C.rec = 18;
  const find = userMatcher(users);
  const existing = await query('SELECT id, client, ext FROM sales WHERE date LIKE $1', [`${month}-%`]);
  const manual = new Set(existing.filter((s) => s.ext !== 'planilha').map((s) => norm(s.client)));
  const fromSheet = new Map(existing.filter((s) => s.ext === 'planilha').map((s) => [norm(s.client), s.id]));
  // Aceita "02/12/2026" e "2/12/2026".
  const br = (d) => { const x = String(d || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return x ? `${x[3]}-${x[2].padStart(2, '0')}-${x[1].padStart(2, '0')}` : null; };
  let added = 0, updated = 0, removed = 0;
  const seen = new Set();
  const recs = {};
  const sal = {};
  const churn = [];
  for (const r of rows.slice(hi + 1)) {
    // Recomendações (coluna S): somadas por closer no dia da reunião (ou da assinatura).
    const nRec = int(r[C.rec]);
    const recDate = br(r[C.rdate]) || br(r[C.data]);
    const closer = find(r[C.closer]);
    if (nRec && closer && recDate?.startsWith(month)) { const k = `${closer.id}|${recDate}`; recs[k] = (recs[k] || 0) + nRec; }

    // SAL do closer (coluna O "Reunião acontecida" marcada): conta no dia da reunião.
    // Só de dezembro/2026 em diante; meses anteriores seguem com o RR da pré-vendas.
    const salDate = br(r[C.rdate]);
    if (month >= SAL_DESDE && closer && norm(r[C.feita]) === 'true' && salDate?.startsWith(month)) { const k = `${closer.id}|${salDate}`; sal[k] = (sal[k] || 0) + 1; }

    // Cancelamento (status "Churn M0/M1"): vai para a lista de cancelamentos do mês da assinatura.
    if (r.some((c) => norm(c).startsWith('churn'))) {
      const cd = br(r[C.data]) || br(r[C.rdate]);
      if (cd?.startsWith(month)) churn.push({ client: String(r[C.lead] || '').trim(), closer_id: closer?.id || null, date: cd, recurring: money(r[C.mrr]), one_time: money(r[C.ot]), booking: money(r[C.booking]) });
      continue;
    }
    if (!r.some((c) => norm(c) === 'negocio fechado')) continue;
    const date = br(r[C.data]);
    if (!date || !date.startsWith(month)) continue;
    const client = String(r[C.lead] || '').trim();
    const key = norm(client);
    if (!client || manual.has(key) || seen.has(key)) continue;
    seen.add(key);
    const mrr = money(r[C.mrr]), ot = money(r[C.ot]), bk = money(r[C.booking]);
    const months = mrr ? Math.max(1, Math.round((bk - ot) / mrr)) : 1;
    // Recebido no caixa (coluna "RECEBIDO CAIXA M1"): vazio ou "-" = sem informação, usa o one time.
    const rec = C.recebido >= 0 ? String(r[C.recebido] || '').trim() : '';
    const cash = month >= CAIXA_DESDE && rec && rec !== '-' ? money(rec) : null;
    const vals = [date, client, mrr + ot, mrr, ot, months, String(r[C.sub] || '').trim() || 'Sem canal', closer?.id || null, find(r[C.bdr])?.id || null, br(r[C.rdate]), cash];
    if (fromSheet.has(key)) {
      // Já veio da planilha: atualiza com o que estiver lá agora.
      await query(`UPDATE sales SET date=$1, client=$2, value=$3, recurring=$4, one_time=$5, months=$6, channel=$7, closer_id=$8, sdr_id=$9, rr_date=$10, cash=$11 WHERE id=$12`, [...vals, fromSheet.get(key)]);
      updated++;
    } else {
      await query(`INSERT INTO sales (date, client, value, recurring, one_time, months, channel, closer_id, sdr_id, rr_date, cash, ext)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'planilha')`, vals);
      added++;
    }
  }
  // Venda que veio da planilha e deixou de estar fechada (ou mudou de mês) sai do BI.
  for (const [key, id] of fromSheet) if (!seen.has(key)) { await query('DELETE FROM sales WHERE id=$1 AND ext=$2', [id, 'planilha']); removed++; }
  await query('DELETE FROM sheet_recs WHERE date LIKE $1', [`${month}-%`]);
  for (const [k, n] of Object.entries(recs)) { const [uid, d] = k.split('|'); await query('INSERT INTO sheet_recs (user_id, date, n) VALUES ($1,$2,$3)', [Number(uid), d, n]); }
  await query('DELETE FROM sheet_sal WHERE date LIKE $1', [`${month}-%`]);
  for (const [k, n] of Object.entries(sal)) { const [uid, d] = k.split('|'); await query('INSERT INTO sheet_sal (user_id, date, n) VALUES ($1,$2,$3)', [Number(uid), d, n]); }
  await query('DELETE FROM sheet_churn WHERE date LIKE $1', [`${month}-%`]);
  for (const c of churn) await query('INSERT INTO sheet_churn (date, client, closer_id, recurring, one_time, booking) VALUES ($1,$2,$3,$4,$5,$6)', [c.date, c.client, c.closer_id, c.recurring, c.one_time, c.booking]);
  return { added, updated, removed, recs: Object.values(recs).reduce((a, n) => a + n, 0), sal: Object.values(sal).reduce((a, n) => a + n, 0), churn: churn.length };
}

// Agenda: lista "Reuniões Marcadas" (Data marcada, Empresa, Closer, Data da reunião, SDR, Funil, Canal, Realizada)
// e lista "Reuniões Realizadas" (Empresa, Closer, Data, SDR, Funil), ao lado dos blocos diários.
// Lê a aba do mês e a do mês anterior (reuniões marcadas no fim do mês caem no seguinte).
async function readMeetings(tabMonth, users) {
  const [y, m] = tabMonth.split('-');
  let rows;
  try { rows = await fetchTab(PRE_SHEET, `${MESES[+m - 1]}${y.slice(2)}`); } catch { rows = await fetchTab(PRE_SHEET, MESES[+m - 1]); }
  const hi = rows.findIndex((r) => r.some((c) => norm(c) === 'reunioes marcadas'));
  if (hi < 0) return [];
  const H = rows[hi].map(norm);
  const at = (name, from = 0) => H.indexOf(name, from);
  const c = { empresa: at('reunioes marcadas') };
  c.closer = at('closer', c.empresa); c.data = at('data da reuniao', c.empresa); c.sdr = at('sdr', c.empresa);
  c.canal = at('funil', c.empresa); c.feito = at('realizada', c.empresa);
  const rEmp = at('reunioes realizadas');
  const find = userMatcher(users);
  const toDate = (v) => {
    const x = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (!x) return null;
    let yy = x[3] ? (x[3].length === 2 ? `20${x[3]}` : x[3]) : y;
    if (!x[3] && +x[2] < +m - 6) yy = String(+y + 1); // dezembro marcando para janeiro
    return `${yy}-${x[2].padStart(2, '0')}-${x[1].padStart(2, '0')}`;
  };
  const done = new Set(rEmp >= 0 ? rows.slice(hi + 1).map((r) => norm(r[rEmp])).filter(Boolean) : []);
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const empresa = String(r[c.empresa] || '').trim();
    const date = toDate(r[c.data]);
    if (!empresa || !date) continue;
    const flag = norm(r[c.feito]);
    const status = done.has(norm(empresa)) || ['true', 'sim', 's', 'x', 'realizada', 'ok'].includes(flag) ? 'realizada'
      : flag.includes('no') || flag.includes('falt') ? 'noshow' : flag.includes('remarc') ? 'remarcada' : 'pendente';
    out.push({ date, empresa, closer_id: find(r[c.closer])?.id || null, sdr_id: find(r[c.sdr])?.id || null, canal: String(r[c.canal] || '').trim(), status });
  }
  return out;
}

export async function syncMeetings(month, users) {
  const [y, m] = month.split('-').map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const list = [];
  for (const tm of [prev, month]) { try { list.push(...await readMeetings(tm, users)); } catch {} }
  // Mesma empresa e data em duas abas: fica a mais recente.
  const uniq = new Map(list.map((x) => [`${norm(x.empresa)}|${x.date}`, x]));
  await query('DELETE FROM sheet_meetings WHERE tab=$1', [month]);
  for (const x of uniq.values()) await query('INSERT INTO sheet_meetings (tab, date, empresa, closer_id, sdr_id, canal, status) VALUES ($1,$2,$3,$4,$5,$6,$7)', [month, x.date, x.empresa, x.closer_id, x.sdr_id, x.canal, x.status]);
  return { meetings: uniq.size };
}

// Roda as duas sincronizações no máximo a cada 3 minutos (ou na hora, com force).
export async function syncMonth(month, { force = false } = {}) {
  const key = `sheets:${month}`;
  const [st] = await query('SELECT at FROM sync_state WHERE key=$1', [key]);
  if (!force && st && Date.now() - new Date(st.at).getTime() < THROTTLE_MS) return null;
  await query('INSERT INTO sync_state (key, at) VALUES ($1, NOW()) ON CONFLICT (key) DO UPDATE SET at=NOW()', [key]);
  const users = await query("SELECT id, name FROM users WHERE active AND role <> 'dev'");
  const out = {};
  try { out.pre = await syncPre(month, users); } catch (e) { out.pre = { error: e.message }; }
  try { out.closer = await syncCloser(month, users); } catch (e) { out.closer = { error: e.message }; }
  try { out.agenda = await syncMeetings(month, users); } catch (e) { out.agenda = { error: e.message }; }
  await query('UPDATE sync_state SET info=$2 WHERE key=$1', [key, JSON.stringify(out)]);
  return out;
}

export async function lastSync(month) {
  const [st] = await query('SELECT at, info FROM sync_state WHERE key=$1', [`sheets:${month}`]);
  return st ? { at: st.at, info: st.info ? JSON.parse(st.info) : null } : null;
}
