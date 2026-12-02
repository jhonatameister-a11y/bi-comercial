import { requireAdmin } from '@/lib/auth';
import { activeUsers } from '@/lib/data';
import { CHANNELS } from '@/lib/calc';
import { MultiSelect, PhotoPicker } from '../admin/user-fields';
import { saveUser } from '../actions';
import { Shell } from '../ui';

export const dynamic = 'force-dynamic';

const ERRORS = { usuario: 'Informe o nome.', email: 'Este e-mail já está em uso.', senha: 'A senha precisa ter 6+ caracteres.' };

export default async function Usuarios({ searchParams }) {
  const user = await requireAdmin();
  const sp = await searchParams;
  const users = await activeUsers();

  return (
    <Shell user={user} active="/usuarios">
      <div className="head">
        <div><h1>Usuários</h1><div className="sub">Acessos, canais, funções e fotos do time · somente administradores.</div></div>
      </div>
      {sp.ok === 'usuario' && <div className="notice">Usuário {sp.who} salvo{sp.pw ? ' com a nova senha' : ' (senha não alterada)'}.</div>}
      {sp.err && <div className="notice err">{sp.who ? `${sp.who}: ` : ''}{ERRORS[sp.err]} Nada foi salvo.</div>}

      <div id="usuarios">
        <div className="grid ugrid">
          {/* Inativos descem para o fim da lista, depois do card de novo usuário. */}
          {[...users.filter((x) => x.active), null, ...users.filter((x) => !x.active)].map((u) => (
            <form action={saveUser} className="card ucard" key={u?.id ?? 'novo'} autoComplete="off">
              {u && <input type="hidden" name="id" value={u.id} />}
              <div className="ucard-head">
                <h3>{u ? u.name : 'Novo usuário'}</h3>
                <span className="ucard-tags">
                  <span className="tag bad u-off">Inativo</span>
                  {u && (u.has_pass && u.email ? <span className="tag good u-on">login ativo</span> : <span className="tag warn u-on">sem acesso ainda</span>)}
                </span>
              </div>
              <div className="ucard-grid">
                <label className="u-name">Nome completo<input name="name" defaultValue={u?.name} required /></label>
                <label className="u-mail">E-mail (login)<input name="email" type="email" defaultValue={u?.email || ''} autoComplete="off" data-1p-ignore data-lpignore="true" /></label>
                <label className="u-pass">{u?.has_pass ? 'Nova senha (opcional)' : 'Senha'}<input name="password" type="text" autoComplete="off" data-1p-ignore data-lpignore="true" placeholder="mín. 6 caracteres" style={{ WebkitTextSecurity: 'disc' }} /></label>
                <div className="u-photo"><PhotoPicker defaultValue={u?.photo} defaultPos={u?.photo_pos} initials={u?.name?.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()} /></div>
                <div className="u-chan"><span className="flabel">Canais</span>
                  <MultiSelect name="channels" options={CHANNELS.map((c) => [c.name, c.name])} defaultValue={u?.channels ? u.channels.split(',').filter(Boolean) : []} placeholder="Selecionar canais" />
                </div>
                <div className="u-func"><span className="flabel">Funções</span>
                  <MultiSelect name="funcs" options={[['closer', 'Closer'], ['pre', 'Pré-vendas'], ['admin', 'Administrador'], ['dev', 'Desenvolvedor']]}
                    defaultValue={[...(u?.funcs || '').split(',').filter(Boolean), ...(u?.is_admin ? ['admin'] : [])]} placeholder="Selecionar funções" />
                </div>
              </div>
              <div className="ucard-foot">
                <label className="toggle"><input type="checkbox" name="active" defaultChecked={u ? u.active : true} /><span /><b className="t-on">Ativo</b><b className="t-off">Inativo</b></label>
                <button>{u ? 'Salvar' : 'Criar usuário'}</button>
              </div>
            </form>
          ))}
        </div>
      </div>
    </Shell>
  );
}
