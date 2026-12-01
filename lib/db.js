// Postgres no Vercel (Neon) via DATABASE_URL; PGlite local em desenvolvimento.
let clientPromise;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  pass TEXT,
  role TEXT NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  channels TEXT NOT NULL DEFAULT '',
  sort INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS goals (
  month TEXT NOT NULL,
  user_id INT NOT NULL,
  metric TEXT NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (month, user_id, metric)
);
CREATE TABLE IF NOT EXISTS team_goals (
  month TEXT PRIMARY KEY,
  faturamento DOUBLE PRECISION NOT NULL DEFAULT 0,
  vendas INT NOT NULL DEFAULT 0,
  noshow_max DOUBLE PRECISION NOT NULL DEFAULT 15
);
CREATE TABLE IF NOT EXISTS entries (
  user_id INT NOT NULL,
  date TEXT NOT NULL,
  leads INT NOT NULL DEFAULT 0,
  ligacoes INT NOT NULL DEFAULT 0,
  conexoes INT NOT NULL DEFAULT 0,
  rm INT NOT NULL DEFAULT 0,
  rr INT NOT NULL DEFAULT 0,
  noshow INT NOT NULL DEFAULT 0,
  propostas INT NOT NULL DEFAULT 0,
  recomendacoes INT NOT NULL DEFAULT 0,
  updated_by INT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, date)
);
CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  date TEXT NOT NULL,
  client TEXT NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  channel TEXT NOT NULL,
  closer_id INT,
  sdr_id INT,
  created_by INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS recurring DOUBLE PRECISION;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS one_time DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS months INT;
UPDATE sales SET recurring = value WHERE recurring IS NULL;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS rr_date TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS deal_id INT;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS remarcados INT NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN IF NOT EXISTS note TEXT;
CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS deals (
  id SERIAL PRIMARY KEY,
  client TEXT NOT NULL,
  recurring DOUBLE PRECISION NOT NULL DEFAULT 0,
  one_time DOUBLE PRECISION NOT NULL DEFAULT 0,
  months INT,
  channel TEXT NOT NULL,
  sdr_id INT,
  closer_id INT,
  stage TEXT NOT NULL DEFAULT 'reuniao',
  rr_date TEXT,
  expected_date TEXT,
  lost_reason TEXT,
  closed_date TEXT,
  notes TEXT,
  sale_id INT,
  created_by INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

// Time e metas de novembro/2026 (Weekly 03/11).
async function seed(q) {
  const [{ n }] = await q('SELECT COUNT(*)::int AS n FROM users');
  if (n > 0) return;
  const people = [
    ['Bruna', 'gerente', true, 'Recomendação,Sofia,Rec Large', 1],
    ['Jhonata', 'closer', true, '', 2],
    ['Evelyn', 'sdr', false, 'Broker', 3],
    ['Pedro Poli', 'bdr', false, 'Recovery', 4],
  ];
  const ids = {};
  for (const [name, role, admin, channels, sort] of people) {
    const [row] = await q(
      'INSERT INTO users (name, role, is_admin, channels, sort) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [name, role, admin, channels, sort]
    );
    ids[name] = row.id;
  }
  const goals = {
    Evelyn: { leads: 71, rm: 43, rr: 37, vendas: 11, faturamento: 275000 },
    'Pedro Poli': { leads: 400, rm: 24, rr: 20, vendas: 4, faturamento: 84000 },
    Bruna: { leads: 120, rm: 6, rr: 5, vendas: 1, faturamento: 25000 },
    Jhonata: { vendas: 16, faturamento: 384000 },
  };
  for (const [name, g] of Object.entries(goals)) {
    for (const [metric, value] of Object.entries(g)) {
      await q('INSERT INTO goals (month, user_id, metric, value) VALUES ($1,$2,$3,$4)', ['2026-11', ids[name], metric, value]);
    }
  }
  await q('INSERT INTO team_goals (month, faturamento, vendas, noshow_max) VALUES ($1,$2,$3,$4)', ['2026-11', 384000, 16, 15]);
}

async function create() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let q;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(url);
    q = (text, params = []) => sql.query(text, params);
    for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await q(stmt);
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const db = new PGlite('./.pglite');
    q = async (text, params = []) => (await db.query(text, params)).rows;
    await db.exec(SCHEMA);
  }
  await seed(q);
  return q;
}

export async function query(text, params) {
  if (!clientPromise) clientPromise = create().catch((e) => { clientPromise = null; throw e; });
  const q = await clientPromise;
  return q(text, params);
}
