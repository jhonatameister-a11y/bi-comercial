import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { ENTRY_FIELDS, todayBR } from '@/lib/calc';
import { saveEntry } from '../actions';
import { Shell } from '../ui';
import Picker from './picker';

export const dynamic = 'force-dynamic';

export default async function Lancar({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date || '') ? sp.date : todayBR();
  const userId = user.is_admin ? Number(sp.user) || user.id : user.id;
  const users = user.is_admin ? await query('SELECT id, name FROM users WHERE active ORDER BY sort, id') : [];
  const [entry] = await query('SELECT * FROM entries WHERE user_id=$1 AND date=$2', [userId, date]);
  const target = users.find((u) => u.id === userId)?.name || user.name;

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
        <div className="fields">
          {ENTRY_FIELDS.map(([k, label]) => (
            <label key={k}>{label}<input type="number" min="0" inputMode="numeric" name={k} defaultValue={entry ? entry[k] : ''} placeholder="0" /></label>
          ))}
        </div>
        <label>Observação do dia (opcional)<input name="note" maxLength={500} defaultValue={entry?.note || ''} placeholder="Ex.: evento, folga, problema no discador, agenda cheia de remarcações…" /></label>
        <div><button>Salvar dia</button></div>
      </form>
    </Shell>
  );
}
