import { requireAdmin } from '@/lib/auth';
import { query } from '@/lib/db';
import { activeUsers } from '@/lib/data';
import { CHANNELS, GOAL_LABEL, GOAL_METRICS, GOALS_BY_FUNC, ROLES, validMonth } from '@/lib/calc';
import { copyGoals, saveGoals, syncSheets } from '../actions';
import { lastSync } from '@/lib/sheets';
import { MoneyInput } from './user-fields';
import { MonthNav, Shell } from '../ui';

export const dynamic = 'force-dynamic';

const ERRORS = { usuario: 'Informe nome e função.', email: 'Este e-mail já está em uso.', senha: 'A senha precisa ter 6+ caracteres.' };

export default async function Admin({ searchParams }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const month = validMonth(sp.month);
  const users = await activeUsers();
  const goalRows = await query('SELECT user_id, metric, value FROM goals WHERE month=$1', [month]);
  const [team] = await query('SELECT * FROM team_goals WHERE month=$1', [month]);
  const goals = {};
  for (const g of goalRows) (goals[g.user_id] ||= {})[g.metric] = Number(g.value);
  const active = users.filter((u) => u.active && u.role !== 'dev');

  return (
    <Shell user={user} active="/admin">
      <div className="head">
        <div><h1>Metas</h1><div className="sub">Metas do mês do time e de cada pessoa · somente administradores.</div></div>
        <MonthNav month={month} path="/admin" />
      </div>
      {sp.ok && <div className="notice">{sp.ok === 'copia' ? 'Metas do mês anterior copiadas (só onde estava vazio).' : 'Metas salvas.'}</div>}
      {sp.err && <div className="notice err">{sp.who ? `${sp.who}: ` : ''}{ERRORS[sp.err]} Nada foi salvo.</div>}

      <form action={saveGoals} className="stack" style={{ gap: 18 }}>
        <input type="hidden" name="month" value={month} />

        <div className="card ucard">
          <div className="ucard-head"><h3>Metas do time</h3><span className="tag neutral">{month.split('-').reverse().join('/')}</span></div>
          <div className="goal-team">
            <label className="goal-tile">Faturamento M1<MoneyInput name="team_faturamento" defaultValue={team?.faturamento ?? ''} /></label>
            <label className="goal-tile">Vendas (logos)<input name="team_vendas" type="number" min="0" defaultValue={team?.vendas ?? ''} placeholder="—" /></label>
            <label className="goal-tile">No-show máximo (%)<input name="team_noshow" inputMode="decimal" defaultValue={team?.noshow_max ?? 15} /></label>
          </div>
          <p className="sub" style={{ margin: 0 }}>Ticket médio da meta = faturamento ÷ vendas. Leads, ligações, reuniões etc. do time = soma das metas individuais.</p>
        </div>

        <div>
          <h2>Metas individuais</h2>
          <div className="sub" style={{ marginBottom: 12 }}>Deixe vazio para não ter meta. Vendas e faturamento de pré-vendas contam as vendas em que a pessoa aparece como pré-venda.</div>
          <div className="grid ugrid">
            {active.map((u) => (
              <div className="card ucard" key={u.id}>
                <div className="ucard-head">
                  <div className="goal-who">
                    <span className="goal-av">{u.photo ? <img src={u.photo} alt="" style={{ objectPosition: `${(u.photo_pos || '50 50').split(' ')[0]}% ${(u.photo_pos || '50 50').split(' ')[1]}%` }} /> : u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
                    <h3>{u.name}</h3>
                  </div>
                  <span className="tag neutral">{(u.funcs || '').split(',').filter(Boolean).map((f) => ({ closer: 'Closer', pre: 'Pré-vendas' }[f])).filter(Boolean).join(' · ') || '—'}</span>
                </div>
                <div className="goal-grid">
                  {GOAL_METRICS.filter(([m]) => (u.funcs || '').split(',').some((f) => GOALS_BY_FUNC[f]?.includes(m))).map(([m, label]) => (
                    <label key={m}>{GOAL_LABEL[m] || label}{['faturamento', 'ticket'].includes(m)
                      ? <MoneyInput name={`g_${u.id}_${m}`} defaultValue={goals[u.id]?.[m] ?? ''} />
                      : <input name={`g_${u.id}_${m}`} inputMode="decimal" defaultValue={goals[u.id]?.[m] ?? ''} placeholder="—" />}</label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="goal-bar">
          <span className="muted">Salva todas as metas de {month.split('-').reverse().join('/')} de uma vez.</span>
          <button>Salvar metas</button>
        </div>
      </form>
      <SyncBox month={month} ok={sp.sync} />
      <form action={copyGoals} style={{ marginTop: 10 }}>
        <input type="hidden" name="month" value={month} />
        <button className="ghost">Copiar metas do mês anterior (só preenche o que está vazio)</button>
      </form>
    </Shell>
  );
}

async function SyncBox({ month, ok }) {
  const st = await lastSync(month);
  const i = st?.info || {};
  const when = st ? new Date(st.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'nunca';
  return (
    <div className="card ucard" style={{ marginTop: 18 }}>
      <div className="ucard-head"><h3>Planilhas Google</h3><span className="tag neutral">atualiza sozinho a cada 3 min</span></div>
      {ok && <div className="notice">Planilhas sincronizadas.</div>}
      <div className="muted" style={{ fontSize: 13, lineHeight: 1.7 }}>
        <div>Última leitura: <b>{when}</b></div>
        <div>Pré-vendas: {i.pre?.error ? <span className="c-bad">{i.pre.error}</span> : i.pre ? `aba ${i.pre.tab} · ${i.pre.days} dias lidos · ${i.pre.people.join(', ') || 'ninguém'}${i.pre.skipped?.length ? ` · sem usuário no BI: ${i.pre.skipped.join(', ')}` : ''}` : '—'}</div>
        <div>Closer: {i.closer?.error ? <span className="c-bad">{i.closer.error}</span> : i.closer ? `${i.closer.added} venda(s) nova(s) · ${i.closer.updated || 0} atualizada(s) · ${i.closer.removed || 0} removida(s) · ${i.closer.recs || 0} recomendação(ões) · ${i.closer.churn || 0} cancelamento(s)` : '—'}</div>
        <div>Agenda: {i.agenda?.error ? <span className="c-bad">{i.agenda.error}</span> : i.agenda ? `${i.agenda.meetings} reuniões na lista de marcadas` : '—'}</div>
      </div>
      <form action={syncSheets} style={{ marginTop: 12 }}>
        <input type="hidden" name="month" value={month} />
        <button data-saving>Sincronizar agora</button>
      </form>
    </div>
  );
}
