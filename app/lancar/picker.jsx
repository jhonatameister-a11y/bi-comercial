'use client';

import { useRouter } from 'next/navigation';

// Trocar data ou pessoa recarrega o formulário daquele dia na hora (com o que já foi lançado nele).
export default function Picker({ date, userId, users, max }) {
  const router = useRouter();
  const go = (d, u) => router.push(`/lancar?date=${d}${u ? `&user=${u}` : ''}`);
  return (
    <div className="card row" style={{ marginBottom: 12 }}>
      <label style={{ flex: '1 1 160px' }}>Data do trabalho
        <input type="date" value={date} max={max} onChange={(e) => e.target.value && go(e.target.value, users.length ? userId : null)} />
      </label>
      {users.length > 0 && (
        <label style={{ flex: '1 1 160px' }}>Pessoa
          <select value={userId} onChange={(e) => go(date, e.target.value)}>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
