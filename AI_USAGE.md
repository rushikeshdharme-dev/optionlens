# AI usage

AI was used as a development assistant, not as a source of market data or trading recommendations. I reviewed generated code, ran tests/builds, and kept the final decisions in the repository.

## Useful prompts

1. “Use a pnpm monorepo with `apps/web`, `apps/api`, and `packages/engine`; set up strict TypeScript, NestJS, Next.js, Prisma, Mongoose, Jest and Docker Compose.”
2. “Implement a pure TypeScript Black–Scholes engine for European calls and puts, including d1/d2, normal helpers, IV, Greeks, input validation and hand-checkable Jest tests.”
3. “Calculate multi-leg expiry payoff analytically: exact breakevens, max profit/loss, and unlimited tails; do not rely on a sampled price grid.”
4. “Add a JWT-protected NestJS strategy analysis endpoint that reuses the existing engine instead of duplicating pricing or payoff formulas.”
5. “Create a responsive Next.js dashboard using only the real API response structures, with loading, error and empty states.”

## An AI-generated mistake and the fix

An early authentication setup selected `bcrypt@5.1.1`. On this machine’s Node 26 runtime, its native binding was unavailable, so loading bcrypt failed before the authentication tests could run. I noticed it by running a direct bcrypt hash/compare command and reading the missing `bcrypt_lib.node` error. I changed the dependency to `bcrypt@6`, regenerated the pnpm lockfile, repaired the workspace links, and reran the authentication suite successfully.

Another generated TypeScript detail also needed review: `@nestjs/jwt` v11 rejected a general environment string for `expiresIn`. The build exposed the type error. I used the library’s exported option type for the assertion rather than weakening the runtime configuration.

## Limits of AI use

AI helped produce scaffolding, test cases and wording. It did not provide live prices, choose trades, or replace verification. Docker and live database integration remain explicitly unverified because Docker was not available in this environment.
