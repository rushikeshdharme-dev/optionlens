
# OptionLens

OptionLens is an options strategy analyzer for European index options. Users can upload option-chain snapshots, create strategies with one to four legs, and analyze theoretical pricing, implied volatility, Greeks, expiry payoff, breakevens, risk limits, and strategy explanations.

## Features

- User registration, login, and JWT authentication.
- CSV-based option-chain snapshot upload and validation.
- Option-chain browsing and filtering.
- Strategy builder supporting one to four option legs.
- Strategy presets including Bull Call Spread, Long Straddle, and Iron Condor.
- Black-Scholes pricing for European calls and puts.
- Implied volatility calculation using bisection.
- Delta, Gamma, Theta, and Vega calculations.
- Expiry payoff curves, maximum profit/loss, and exact breakeven calculations.
- Theoretical strategy P&L analysis.
- Strategy explanations using OpenAI or a deterministic mock provider.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, React, Tailwind CSS |
| Backend | NestJS, TypeScript |
| Analytics | Pure TypeScript Black-Scholes engine |
| Relational database | PostgreSQL, Prisma |
| Document database | MongoDB, Mongoose |
| Authentication | JWT, Passport, bcrypt |
| AI explanation | OpenAI Responses API with mock fallback |
| Package manager | pnpm workspaces |
| Containerization | Docker, Docker Compose |
| Testing | Jest, ESLint |

## Architecture

```text
apps/web        Next.js dashboard and API proxy
apps/api        NestJS REST API and application services
packages/engine Black-Scholes, IV, Greeks and payoff analytics

PostgreSQL      Users, strategies and strategy legs
MongoDB         Uploaded option-chain snapshots
```

The browser communicates with the backend through the Next.js `/backend/*` rewrite. The API uses PostgreSQL for relational application data and MongoDB for option-chain snapshots.

The backend maps saved strategy data into the shared `@optionlens/engine` package rather than duplicating pricing and payoff calculations.

## Requirements

For local development:

- Node.js 22 or later
- pnpm 10 or later
- PostgreSQL
- MongoDB

For Docker:

- Docker Desktop with Docker Compose
- WSL 2 on supported Windows installations

## Local Development Setup

Install dependencies:

```powershell
pnpm install
```

Copy the environment example:

```powershell
Copy-Item .env.example .env
```

Set a unique, strong `JWT_SECRET` in `.env`.

Configure PostgreSQL and MongoDB URLs for your local database services.

Generate the Prisma client and apply migrations:

```powershell
pnpm --filter @optionlens/api prisma:generate
pnpm --filter @optionlens/api prisma:migrate
```

Start the development applications:

```powershell
pnpm dev
```

The default local development URLs are:

- Web: http://localhost:3000
- API: http://localhost:3001
- API health: http://localhost:3001/health
- Web health: http://localhost:3000/health

A sample option-chain CSV is available at:

`apps/api/samples/option-chain.csv`

Use a future expiry date relative to the snapshot date when testing strategy analysis.

## Docker Compose Setup

Docker Compose runs the complete application stack:

- Next.js frontend
- NestJS API
- PostgreSQL
- MongoDB

Create your local environment file:

```powershell
Copy-Item .env.example .env
```

Set a unique, strong `JWT_SECRET`. Keep `.env` private and never commit it.

Validate the Compose configuration:

```powershell
docker compose config --quiet
```

Build and start all services:

```powershell
docker compose up -d --build
```

Check container status:

```powershell
docker compose ps
```

View service logs:

```powershell
docker compose logs --tail=100
```

### Docker Ports

Host ports are configurable through environment variables.

| Service | Environment variable | Container port | Host port used in verified run |
|---|---|---:|---:|
| Web | WEB_PORT | 3000 | 3000 |
| API | API_PORT | 3001 | 3001 |
| PostgreSQL | POSTGRES_PORT | 5432 | 5433 |
| MongoDB | MONGO_PORT | 27017 | 27018 |

The Compose defaults for Web and API are 3002 and 3003 when those variables are not supplied. The values in your local `.env` can override those defaults.

Inside the Docker network, services communicate using:

- API: `http://api:3001`
- PostgreSQL: `postgres:5432`
- MongoDB: `mongo:27017`

### Database Migrations

The API container runs:

```bash
prisma migrate deploy
```

before starting the NestJS application.

Compose waits for PostgreSQL and MongoDB health checks before starting the API.

PostgreSQL and MongoDB use named Docker volumes to retain database data across container restarts.

Stop the application:

```powershell
docker compose down
```

This preserves the named database volumes.

To remove containers and database volumes permanently:

```powershell
docker compose down -v
```

Use the volume-removal command carefully because it deletes the persisted database data.

## Environment Variables

| Variable | Purpose |
|---|---|
| JWT_SECRET | Required secret for signing JWTs |
| JWT_EXPIRES_IN | JWT lifetime |
| OPENAI_API_KEY | Optional OpenAI API key |
| OPENAI_MODEL | OpenAI model name |
| DATABASE_URL | PostgreSQL connection string |
| MONGODB_URI | MongoDB connection string |
| API_URL | Backend URL used by the frontend proxy |
| WEB_PORT | Configurable host port for frontend |
| API_PORT | Configurable host port for API |
| POSTGRES_PORT | Configurable PostgreSQL host port |
| MONGO_PORT | Configurable MongoDB host port |

The example database credentials are intended for local development only. Use unique, strong credentials in production.

Never commit `.env` files, API keys, JWT secrets, or production credentials.

## API Overview

| Area | Endpoints |
|---|---|
| Authentication | POST `/auth/signup`, POST `/auth/login`, GET `/auth/profile` |
| Option chains | POST `/option-chains/upload`, GET `/option-chains/snapshots`, GET `/option-chains/latest/:symbol`, GET `/option-chains/options` |
| Strategies | POST `/strategies`, GET `/strategies`, GET `/strategies/:id`, DELETE `/strategies/:id` |
| Analysis | GET `/strategies/:id/analysis` |
| Explanation | POST `/strategies/:id/explain` |
| Health | GET `/health` |

Protected routes require:

```text
Authorization: Bearer <token>
```

The API health endpoint reports application and database connectivity.

## Analytics Engine

The shared engine is implemented in pure TypeScript.

It supports:

- Black-Scholes pricing for non-dividend-paying European calls and puts.
- Implied volatility solving using bounded bisection.
- Delta, Gamma, Theta, and Vega.
- Theta per calendar day.
- Vega per one implied-volatility percentage point.
- Strategy expiry payoff calculations.
- Maximum profit and maximum loss.
- Exact analytical breakeven calculations.
- Snapshot-based theoretical P&L analysis.

The default continuously compounded risk-free rate is 6.5%, unless overridden by the caller.

Time to expiry is calculated using the snapshot timestamp and 15:30 IST on the expiry date, divided by 365.

## AI Strategy Explanation

The application uses a provider abstraction for strategy explanations.

When a valid `OPENAI_API_KEY` is configured, the OpenAI explanation provider is selected.

When the key is missing, the application uses a deterministic mock provider. This allows the explanation feature to remain available without an external API dependency.

The explanations are educational summaries based on saved strategy analysis and are not investment advice.

## Verification Status

The following checks were completed during development:

- Engine unit tests, lint, and TypeScript build.
- API unit tests, lint, and TypeScript build.
- Frontend lint and production build.
- Manual local testing of authentication, CSV upload, option-chain browsing, strategy creation, payoff analysis, Greeks, and strategy explanation.
- Docker Compose configuration validation.
- Successful Docker builds for both API and frontend images.
- Successful Docker Compose startup of PostgreSQL, MongoDB, NestJS API, and Next.js frontend.
- All four Docker containers reached healthy status.
- Both Prisma migrations were successfully applied against the Docker PostgreSQL database.
- API health endpoint confirmed PostgreSQL and MongoDB connectivity.
- Web health endpoint returned HTTP 200.
- Docker frontend health-check binding was corrected and verified.

The complete browser workflow has not yet been revalidated end-to-end against the Docker deployment. Automated browser-based E2E tests are not included.

## Known Limitations

- Option-chain snapshots are uploaded manually; there is no live market-data integration.
- Strategy analysis is calculated on demand; computed analysis snapshots are not persisted.
- The engine uses JavaScript `number` values. A production financial system should use decimal arithmetic and explicit exchange rounding rules.
- Charts are lightweight SVG implementations rather than a dedicated charting library.
- The deterministic mock explanation provider is not an actual LLM response.

OptionLens is an educational options analytics project and does not provide investment advice.
