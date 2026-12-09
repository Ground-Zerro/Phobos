# PhobosWG Playwright E2E & Visual Regression Suite

Isolated Playwright test suite for verifying the PhobosWG frontend against real production Docker containers (Linux staging server or GitHub Actions CI). Kept outside `src/` so `src/package.json`, `src/pnpm-lock.yaml`, and the production `Dockerfile` remain untouched.

## Test Coverage

- `tests/setup.spec.ts`: Full `/setup/1` → `/setup/4` wizard against a fresh uninitialized container (`E2E_SETUP_BASE_URL`), password toggle accessibility, TLS step cards, and first admin login.
- `tests/e2e-live.spec.ts`: Real production API flows — auth, password visibility toggle, all 9 upstream footer links, WireGuard & SOCKS5 client CRUD, `StatStrip` decoupling during `?filter=` search with zero layout shift, sort, QR SVG/alt & Config dialogs, toggle persistence, client edit/delete, all 6 Admin tabs, `Admin/CidrDialog` reopen state reset, `/me` 2FA status & setup UI, logout, and **real server-side RBAC** using a seeded `roles.CLIENT` (`role=2`) user.
- `tests/visual-and-a11y.spec.ts` (runs in **Chromium, Firefox, and WebKit**): Compiled Tailwind opacity modifiers (`bg-canvas/95`, `bg-ink-4/70`), real WCAG AA contrast ratios (`>= 4.5:1`) in light & dark themes, exact numerical RX/TX totals & live rates (`580 MB`/`120 MB`, `3 KB/s`/`1 KB/s`), `?filter=` parameter without duplicate bursts, mobile sticky nav alignment at `14px` root font-size (`56px === 56px`), chart heights on desktop & mobile, 32-char client name & IPv6 overflow checks (`375px`, `768px`, `1280px`), multi-locale checks (`en`, `ru`, `zh-CN`, `de`), interactive semantics, and strict Chromium Linux visual regression snapshots (`toHaveScreenshot`).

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

```bash
cd e2e
npx playwright test --project=chromium tests/visual-and-a11y.spec.ts --update-snapshots
```
