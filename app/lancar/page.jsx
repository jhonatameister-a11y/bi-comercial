import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { CHANNELS, CHANNEL_FIELDS, ENTRY_FIELDS, NO_CHANNEL, todayBR } from '@/lib/calc';
import { saveEntry } from '../actions';
import { Shell } from '../ui';
import Picker from './picker';

export const dynamic = 'force-dynamic';

export default async function Lancar({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date || '') ? sp.date : todayBR();
  const userId = user.is_admin ? Number(sp.user) || user.id : user.id;
  const users = user.is_admin ? await query('SELECT id, name FROM users WHERE active AND role <> \'dev\' ORDER BY sort, id') : [];
  const [entry] = await query('SELECT * FROM entries WHERE user_id=$1 AND date=$2', [userId, date]);
  const target = users.find((u) => u.id === userId)?.name || user.name;
  // Closer (sem pré-vendas) lança só o que é dele; os demais campos seguem guardados como estão.
  const [{ funcs, channels } = {}] = await query('SELECT funcs, channels FROM users WHERE id=$1', [userId]);
  const fs = String(funcs || '').split(',');
  const closerOnly = fs.includes('closer') && !fs.includes('pre');
  const CLOSER_FIELDS = { rr: 'Calls realizadas', noshow: 'No-show', propostas: 'Propostas enviadas', recomendacoes: 'Recomendações' };
  const shown = closerOnly ? ENTRY_FIELDS.filter(([k]) => k in CLOSER_FIELDS).map(([k]) => [k, CLOSER_FIELDS[k]]) : ENTRY_FIELDS;
  // Pré-vendas lança o funil (leads, SQL, marcadas, realizadas, no-show) por canal.
  const byChannel = !closerOnly;
  const chRows = byChannel ? await query('SELECT * FROM channel_entries WHERE user_id=$1 AND date=$2', [userId, date]) : [];
  const mine = String(channels || '').split(',').filter((c) => CHANNELS.some((x) => x.name === c));
  const rowsCh = [...new Set([...(mine.length ? mine : CHANNELS.map((c) => c.name)), ...chRows.map((r) => r.channel)])];
  // Dia lançado antes do lançamento por canal: o total antigo aparece numa linha "Sem canal" para não se perder.
  const legacy = byChannel && entry && !chRows.length && CHANNEL_FIELDS.some(([k]) => entry[k]);
  if (legacy) rowsCh.push(NO_CHANNEL);
  const chVal = (c, k) => (c === NO_CHANNEL && legacy ? entry[k] : chRows.find((r) => r.channel === c)?.[k] ?? '');
  // Pré-vendas (sem ser closer) não lança propostas, recomendações nem SQL; os valores que já existirem ficam guardados.
  const preOnly = fs.includes('pre') && !fs.includes('closer');
  const PRE_HIDE = ['propostas', 'recomendacoes'];
  const chFields = CHANNEL_FIELDS.filter(([k]) => !(preOnly && k === 'mql'));
  const shownFields = (byChannel ? shown.filter(([k]) => !CHANNEL_FIELDS.some(([f]) => f === k)) : shown).filter(([k]) => !(preOnly && PRE_HIDE.includes(k)));
  const hiddenBase = ENTRY_FIELDS.filter(([k]) => !shown.some(([s]) => s === k));

  return (
    <Shell user={user} active="/lancar">
      <div className="head">
        <div>
          <h1>Lançar o dia</h1>
          <div className="sub">Esqueceu de lançar ontem? Troque a data abaixo: o lançamento conta no dia escolhido. Vendas são lançadas uma a uma em “Vendas”.</div>
        </div>
      </div>
      {sp.ok && <div className="notice">Lançamento de {target} em {date.split('-').reverse().join('/')} salvo.</div>}

      <Picker date={date} userId={userId} users={users} max={todayBR()} />

      <form action={saveEntry} className="card stack" key={`${userId}-${date}`}>
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="user_id" value={userId} />
        <h2>{target} · lançando para {date.split('-').reverse().join('/')}{entry && <span className="tag neutral" style={{ marginLeft: 8 }}>já lançado, editando</span>}</h2>
        {byChannel && (
          <div>
            <span className="flabel">Funil por canal</span>
            <div className="tbl">
              <table className="grid-input ch-grid">
                <thead><tr><th>Canal</th>{chFields.map(([k, l]) => <th key={k} className="n">{l}</th>)}</tr></thead>
                <tbody>
                  {rowsCh.map((c, i) => {
                    const meta = CHANNELS.find((x) => x.name === c);
                    return (
                      <tr key={c}>
                        <td><input type="hidden" name="ch_name" value={c} />{meta ? <>{meta.sub} <span className="muted">· {meta.origem}</span></> : <span className="muted">Sem canal (lançado antes)</span>}</td>
                        {CHANNEL_FIELDS.filter(([k]) => !chFields.some(([f]) => f === k)).map(([k]) => <input key={k} type="hidden" name={`ch_${i}_${k}`} value={chVal(c, k) || 0} />)}
                        {chFields.map(([k]) => (
                          <td key={k} className="n"><input type="number" min="0" inputMode="numeric" name={`ch_${i}_${k}`} defaultValue={chVal(c, k)} placeholder="0" aria-label={`${k} ${c}`} /></td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!mine.length && <div className="sub" style={{ marginTop: 6 }}>Mostrando todos os canais. Para ver só os seus, marque os canais desta pessoa em Usuários.</div>}
          </div>
        )}
        <div className="fields">
          {[...hiddenBase, ...ENTRY_FIELDS.filter(([k]) => preOnly && PRE_HIDE.includes(k))].map(([k]) => <input key={k} type="hidden" name={k} value={entry ? entry[k] : 0} />)}
          {shownFields.map(([k, label]) => (
            <label key={k}>{label}<input type="number" min="0" inputMode="numeric" name={k} defaultValue={entry ? entry[k] : ''} placeholder="0" /></label>
          ))}
        </div>
        <label>Observação do dia (opcional)<input name="note" maxLength={500} defaultValue={entry?.note || ''} placeholder="Ex.: evento, folga, problema no discador, agenda cheia de remarcações…" /></label>
        <div><button>Salvar dia</button></div>
      </form>
    </Shell>
  );
}
