# OptionLens

OptionLens is an options strategy analyser for European index options. A user uploads an option-chain snapshot, builds a strategy with one to four legs, and sees Black–Scholes IV/Greeks, expiry payoff, breakevens, risk limits, a theoretical P&L curve, and a plain-English explanation.

## Setup

Prerequisites: Node 22+, pnpm 10+, PostgreSQL, and MongoDB. Docker is supported by the project configuration, but has not been run in this development environment because Docker is unavailable here.

```bash
pnpm install
copy .env.example .env
```

Set a strong, unique `JWT_SECRET` in `.env`. The API reads `.env` from the repository root. For local API development, use local-host database URLs from `.env.example`.

```bash
pnpm --filter @optionlens/api prisma:generate
pnpm --filter @optionlens/api prisma:migrate
pnpm dev
```

The web app runs on `http://localhost:3000`; the API runs on `http://localhost:3001`. A sample upload is at [apps/api/samples/option-chain.csv](apps/api/samples/option-chain.csv).

To use Compose on a Docker-enabled machine, create `.env`, set `JWT_SECRET`, then run:

```bash
docker compose up --build
```

The API image runs `prisma migrate deploy` after PostgreSQL becomes healthy. Compose has not been validated or started in this environment.

## Architecture

```text
apps/web        Next.js App Router dashboard and API proxy
apps/api        NestJS REST API, JWT auth, Prisma, Mongoose
packages/engine Pure TypeScript Black–Scholes, IV, Greeks, payoff and analytics
PostgreSQL      Users, strategies and strategy legs
MongoDB         Uploaded option-chain snapshots
```

The browser calls `/backend/*`; Next.js rewrites this to the Nest API, so browser calls do not need a separate CORS setup. PostgreSQL owns relational user/strategy data. MongoDB owns the uploaded chain data used to price saved strategy legs. The API maps persisted data into `@optionlens/engine`; it does not duplicate the engine’s pricing or payoff formulas.

## Environment variables

| Variable         | Purpose                                                                          |
| ---------------- | -------------------------------------------------------------------------------- |
| `JWT_SECRET`     | Required, long random secret used to sign and verify JWTs.                       |
| `JWT_EXPIRES_IN` | JWT lifetime; defaults to `1d`.                                                  |
| `OPENAI_API_KEY` | Optional. When omitted, the deterministic mock explanation provider is selected. |
| `OPENAI_MODEL`   | Optional OpenAI model name; defaults to `gpt-4o-mini`.                           |
| `DATABASE_URL`   | PostgreSQL URL used by Prisma.                                                   |
| `MONGODB_URI`    | MongoDB URL used by Mongoose.                                                    |
| `API_URL`        | Internal API URL used by the Next.js rewrite; Compose uses `http://api:3001`.    |

Never commit `.env` or real keys.

## API overview

| Area          | Endpoints                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Auth          | `POST /auth/signup`, `POST /auth/login`, `GET /auth/profile`                                                                    |
| Option chains | `POST /option-chains/upload`, `GET /option-chains/snapshots`, `GET /option-chains/latest/:symbol`, `GET /option-chains/options` |
| Strategies    | `POST /strategies`, `GET /strategies`, `GET /strategies/:id`, `DELETE /strategies/:id`                                          |
| Analytics     | `GET /strategies/:id/analysis`, `POST /strategies/:id/explain`                                                                  |
| Health        | `GET /health` checks PostgreSQL and MongoDB connectivity; web also exposes `GET /health`.                                       |

Protected routes require `Authorization: Bearer <token>`. Strategy legs contain only direction, option type, strike and lots. The backend resolves entry prices from the selected user-owned option-chain snapshot.

## How the engine works

The engine is pure TypeScript. It prices non-dividend-paying European calls and puts with Black–Scholes, finds IV by bisection, and calculates delta, gamma, theta per calendar day, and vega per one IV point. The default continuously compounded risk-free rate is 6.5%, unless a caller supplies another rate.

For strategy expiry payoff, every leg is a straight line between strikes. The engine solves zero crossings on those lines, so breakevens are exact rather than read from a chart. Time to expiry is measured from the snapshot instant to 15:30 IST on expiry, divided by 365.

### Bull call spread worked by hand

Assume one unit of the underlying:

- Buy a 100 CE for ₹5.
- Sell a 110 CE for ₹2.

Net premium = ₹5 paid − ₹2 received = **₹3 debit**.

- At or below 100, both calls expire worthless, so the **maximum loss is ₹3**.
- Above 110, the long call is worth `spot − 100` and the short call loses `spot − 110`; their intrinsic-value difference is ₹10. After the ₹3 debit, **maximum profit is ₹7**.
- Breakeven is the long strike plus the net debit: `100 + 3 = 103`.

For an exchange lot, multiply every amount by lots × lot size. With 75 units and one lot, the figures are ₹225 debit/max loss and ₹525 maximum profit.

## Known limitations

- Docker Compose, live PostgreSQL migrations, and end-to-end database connectivity are pending verification because Docker is unavailable in this environment.
- Current tests are unit tests; there is no live database or browser E2E suite.
- Snapshots are uploaded manually; there is no live market-data feed.
- Analysis is calculated on demand; computed result snapshots are not yet persisted to MongoDB.
- The engine uses JavaScript `number` values. Calculations retain full precision internally; the UI formats displayed values. A production ledger should use decimal money types and explicit exchange rounding rules.
- The charts are intentionally lightweight SVG line charts, not a full charting package.
- This application is educational analysis software, not investment advice.
