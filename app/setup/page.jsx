import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import SetupForm from './form';

export const dynamic = 'force-dynamic';

export default async function Setup() {
  const [{ n }] = await query('SELECT COUNT(*)::int AS n FROM users WHERE pass IS NOT NULL');
  if (n > 0) redirect('/login');
  const users = await query("SELECT id, name FROM users WHERE is_admin OR role='gerente' ORDER BY sort");
  return <SetupForm users={users} />;
}
