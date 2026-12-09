# PhobosWG Playwright E2E & Visual Regression Suite

Isolated Playwright test suite for verifying the PhobosWG frontend against real production Docker containers (Linux staging server or GitHub Actions CI). Kept outside `src/` so `src/package.json`, `src/pnpm-lock.yaml`, and the production `Dockerfile` remain untouched.

## Test Coverage

- `tests/setup.spec.ts` (Chromium): Full `/setup/1` → `/setup/4` wizard against a fresh uninitialized container (`E2E_SETUP_BASE_URL`), password toggle accessibility, TLS step cards, and first admin login.
- `tests/e2e-live.spec.ts` (Chromium): Real production API flows — auth, password visibility toggle, all 9 upstream footer links, WireGuard & SOCKS5 client CRUD, R1 loopback validation on `/api/admin/interface` and generated client config target check, single-request search with StatStrip isolation & height/layout-shift stability, sort, QR SVG/alt & Config dialogs, toggle persistence, client edit/delete, all 6 Admin tabs, `Admin/CidrDialog` reopen state reset, `/me` 2FA UI & full TOTP enable/login/disable round-trip, same-tab account switch isolation (admin → logout → `roles.CLIENT` with delayed & failed `/api/client`), and **real server-side RBAC + ownership mutation denial** using a seeded `roles.CLIENT` (`role=2`) user.
- `tests/cross-browser-smoke.spec.ts` (**Chromium, Firefox, and WebKit**): Live login, client create/toggle/delete, search filter persistence across route return (D3), `200%` text scaling overflow check, `UserMenu` keyboard navigation (D6), and logout.
- `tests/visual-and-a11y.spec.ts` (**Chromium, Firefox, and WebKit**): Compiled Tailwind opacity modifiers (`bg-canvas/95`, `bg-ink-4/70`), contrast checks (`>= 4.5:1`) for 4 key semantic UI token pairs in light & dark themes, time-normalized RX/TX rates & null-gap spike protection (D1/D2), single-request search & filter persistence (D3/R3), initial failure / stale warning / `401` session redirect recovery (D4), `64`-char preset name containment at `320px` (D5), mobile `375px` `UserMenu` accessible name & keyboard navigation (D6), `prefers-reduced-motion: reduce` computed style checks (D7), online 3-minute window expiration & localized `LastSeen` timestamps (S3), mobile sticky nav alignment at `14px` root font-size (`56px === 56px`), chart heights on desktop & mobile, multi-locale checks (`en`, `ru`, `zh-CN`, `de`), interactive semantics, and Linux x86_64 Chromium visual regression snapshots (`toHaveScreenshot`, Chromium project only).

## Running on an Isolated Linux Host

```bash
# 1. Install pinned Playwright dependencies and browsers
cd e2e
npm ci
npx playwright install --with-deps chromium firefox webkit

# 2. Build production Dockerfile and run the full suite against isolated containers
cd ..
bash e2e/run-docker-e2e.sh
```

To reuse an already-built Docker image:

```bash
PHOBOS_E2E_IMAGE=phobos:staging PHOBOS_E2E_SKIP_BUILD=true bash e2e/run-docker-e2e.sh
```

## Updating Visual Regression Baselines (Linux x86_64)

Visual regression baselines are pinned to **Ubuntu 24.04 x86_64 + Chromium** (matching `.github/workflows/e2e.yml`). Always regenerate baselines through the isolated Docker harness so the app container is started on the expected port with deterministic fixtures:

```bash
bash e2e/run-docker-e2e.sh --project=chromium tests/visual-and-a11y.spec.ts --update-snapshots
```

CI runs without `--update-snapshots` and verifies that all 10 required Linux Chromium baseline PNGs exist in Git.
