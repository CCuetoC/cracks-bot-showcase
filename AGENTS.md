<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project guidance

- Cracks-Bot is a Next.js App Router monolith deployed to Vercel. Its main boundaries are Neon PostgreSQL/Auth/Object Storage, Telegram/grammY and the voucher-verification provider adapters.
- Before creating or changing UI, read the root `DESIGN.md` and follow its visual tokens, component rules, responsive guidance and accessibility guardrails.
- Keep human project orientation in `README.md`, technical architecture in `docs/architecture.md`, decisions in `docs/adr/`, behavior contracts in `docs/specs/` and delivery status in `docs/project-status.md`.

## Spec-driven workflow

- For behavior, schema, security or integration changes, identify the relevant spec before coding and update it when the contract changes. Small bug fixes, tests and documentation-only edits do not require a new spec.
- Update an ADR when changing an architectural decision; preserve its context, alternatives, consequences and `Review Trigger`.
- Keep changes scoped to the task. Avoid unrelated refactors and invented directories, commands or abstractions.
- Use Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`) and do not report completion without evidence from the relevant checks.

## Delivery & working-tree discipline

- The Production release source is GitHub repository `CCuetoC/cracks-bot`, branch `main`; Vercel Production tracks `main`. The release path is: review and verify the change, commit it, update `origin/main` through GitHub, then let the GitHub–Vercel integration create the Production deployment. Do not deploy directly through Vercel CLI or API.
- For a Production release, target `main`. A feature-branch deployment does not publish Production, and a branch-specific URL is not a release prerequisite.
- At the start of each task, inspect the current branch, upstream, uncommitted changes and unpushed commits. Before staging, account for every changed and untracked file; never use a blanket stage for a shared or dirty checkout.
- Keep parallel-task changes isolated. Do not include pre-existing or unrelated changes in a commit merely because they share the checkout. If scope or ownership is unclear, identify the exact files and clarify before staging.
- When the task owner asks to ship, complete relevant checks, inspect the final diff, create a Conventional Commit, publish it to `main` through GitHub in the same task, and verify the resulting Vercel Production deployment is `READY`, targets `production`, and serves the production domain. Verify `/api/health` when applicable; health does not prove authenticated UI behavior.
- Obtain explicit user authorization before a Production code release, Production migration, or external configuration change. After authorization, use the established GitHub-to-Production path without asking again which branch.
- If GitHub reports a failed update, diagnose the exact response from GitHub; do not assign a cause that the available evidence does not identify. Do not create no-op commits or change publishing routes to get around an actual permission or branch-protection refusal.
- For UI work requested for review, provide the verified Production URL only after the deployment is ready. Distinguish automated checks, health checks and the user's authenticated visual/functional acceptance.
- At handoff, state the commit published to `main`, the verified Production deployment state, and any remaining test or action. Preserve unrelated user work.
## Setup & Commands

Run only the commands relevant to the task.

### Install and develop

```bash
pnpm install --frozen-lockfile
pnpm dev
```

### Verify changes

`pnpm test:integration` requires the configured test/Neon environment.

```bash
pnpm lint
pnpm test:unit
pnpm test:integration
pnpm build
```

### Database tasks

Use reviewed Drizzle migrations. `pnpm db:migrate` requires `DATABASE_URL_UNPOOLED`; never run migrations during `next build`. Do not use `pnpm db:push` against shared or production data without explicit authorization. Apply schema changes to a test/Neon branch and verify them before any production migration.

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

### Optional voucher benchmarks

Run these only when relevant to the task.

```bash
pnpm ai:benchmark
pnpm ai:text-benchmark
```

## Security and architecture invariants

- Derive authorization from the authenticated actor on the server. Treat client-provided `academyId`, `athleteId`, role and invitation fields as untrusted references.
- Every tenant-scoped read and mutation must enforce academy membership, role and resource ownership. Never expose data across academies.
- `platform_owner`/`platform_admin` operate the control plane; `platform_support` is read-only support; academy roles are limited to their academy; guardians and adult athletes enter through Telegram.
- Pilot privacy policy: instructors/coaches receive no academy-app access, Telegram bot or athlete roster; the academy owner/admin records attendance. Do not grant legacy `coach` memberships staff access. Keep authenticated QA isolated from real customer tenants (see `docs/specs/0003-schedules-and-attendance.md`).
- Tenant lifecycle: `suspended` and `archived` must be denied consistently in pages, APIs, payment submission and Telegram; `/platform` must still allow platform admins to restore a tenant (see `docs/specs/0006-platform-academy-lifecycle.md`).
- Keep `/platform`, the academy dashboard `/`, and the Telegram Mini App `/portal` as distinct access surfaces. Do not use UI visibility as authorization.
- Keep `APP_DEMO_MODE` limited to non-production development. Production metrics and records must come from Neon.
- Never commit `.env` files, credentials, API keys or Telegram secrets. Never log voucher images, raw provider responses or unnecessary personal data.
- Store voucher images privately for 45 days, then purge the binary and file-asset reference while retaining payment metadata/audit. Preserve recoverable payment states when storage, AI or database operations fail.
- Require `TELEGRAM_WEBHOOK_SECRET` for the Telegram webhook; return `503` when missing and `401` for a missing or incorrect header. Compare it in constant time and never log it.
- Keep voucher persistence before remote AI work; final automatic/manual payment decisions must lock and reread the receipt and charge, use a guarded atomic balance increment that cannot exceed the charge, and commit the allocation, receipt state and audit together. Manual approval requires a reviewer-confirmed positive amount within the live balance; audit declared, extracted and confirmed amounts separately. Do not keep a database transaction open across provider calls.
- Preserve date-only `YYYY-MM-DD` values literally in voucher consensus; normalize timestamps to `America/Lima` before comparing calendar days.
- Apply schema changes through reviewed Drizzle migrations and use `DATABASE_URL_UNPOOLED` for migration operations. Keep transaction-sensitive payment logic atomic.

## Verification & Testing

- For code changes, run `pnpm lint`, the relevant tests and `pnpm build`; run `pnpm test:integration` for database, auth, Telegram or tenant changes.
- For schema changes, generate and review the migration, apply it to a test/Neon branch, then run integration tests before production.
- For UI changes, verify responsive behavior, keyboard/focus states and the relevant authenticated route. Keep automated authenticated E2E in isolated QA; never use real customer tenants as test data. A health check is not visual or functional acceptance.
- Run `git diff --check` and inspect the final diff. Do not claim a deployment or migration succeeded without checking its result.
- Production deploys, production migrations and external configuration changes require explicit authorization in the active task.
