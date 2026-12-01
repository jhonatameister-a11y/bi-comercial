# BI Comercial · V4 Carvalho & Co

Next.js 15 (App Router). Banco: Postgres (Neon) em produção via `DATABASE_URL`; sem essa variável usa PGlite local (`.pglite/`).

## Rodar local
```
npm install
npm run dev
```
Login local de teste: crie um usuário em "Metas & usuários" ou pela base local.

## Publicar
Produção na Vercel (projeto `bi-comercial`). Variáveis de ambiente ficam na Vercel — nunca suba `.env` para o repositório.

## Estrutura
- `app/` — telas (dashboard, closer, pré-vendas, lançar, pipeline, vendas, histórico, admin)
- `app/actions.js` — ações de servidor (salvar lançamento, venda, metas…)
- `lib/calc.js` — regras de cálculo (pace, metas, booking)
- `lib/data.js` — leitura e agregação do mês
- `lib/db.js` — conexão e schema do banco
