# PhobosWG Playwright E2E & Visual Regression Suite

Isolated Playwright test suite for verifying the PhobosWG frontend against real production Docker containers (Linux staging server or GitHub Actions CI). Kept outside `src/` so `src/package.json`, `src/pnpm-lock.yaml`, and the production `Dockerfile` remain untouched.

## Test Coverage

- `tests/setup.spec.ts`: Full `/setup/1` → `/setup/4` wizard against a fresh uninitialized container (`E2E_SETUP_BASE_URL`), password toggle accessibility, TLS step cards, and first admin login.
- `tests/e2e-live.spec.ts`: Real production API flows — auth, password visibility toggle, all 9 upstream footer links, WireGuard & SOCKS5 client CRUD, `StatStrip` decoupling during search with zero layout shift, sort, QR/Config dialogs, toggle persistence, client edit/delete, all 6 Admin tabs, `Admin/CidrDialog` reopen state reset, and `/me` 2FA status & logout.
- `tests/visual-and-a11y.spec.ts`: Compiled Tailwind opacity modifiers (`bg-canvas/95`, `bg-ink-4/70`), real Chromium WCAG AA contrast ratios (`>= 4.5:1`) in light & dark themes, RX/TX direction, mobile sticky nav alignment (`64px`), chart sizing on desktop & mobile, 32-char client name & IPv6 overflow checks (`375px`, `768px`, `1280px`), multi-locale checks (`en`, `ru`, `zh-CN`, `de`), interactive semantics, non-admin RBAC nav visibility, and full-page visual regression captures.

## Running on an Isolated Linux Host (Recommended)

```bash
# 1. Install Playwright dependencies and Chromium
cd e2e
npm install
npx playwright install --with-deps chromium

# 2. Build production Dockerfile and run the full suite against isolated containers
cd ..
bash e2e/run-docker-e2e.sh
```

To reuse an already-built Docker image:

```bash
PHOBOS_E2E_IMAGE=phobos:staging PHOBOS_E2E_SKIP_BUILD=true bash e2e/run-docker-e2e.sh
```

## Running Against an Existing Staging Server

```bash
cd e2e
PLAYWRIGHT_BASE_URL=https://127.0.0.1:51831 \
E2E_USERNAME=admin \
E2E_PASSWORD='your-password' \
npx playwright test
```

(`ignoreHTTPSErrors: true` is enabled by default for self-signed staging certificates.)

## Visual Regression Baselines

Every run saves full-page screenshots under `e2e/test-results/visual-screenshots/` and attaches them to the HTML report. To generate or update strict pixel-diff baselines on Linux:

```bash
cd e2e
E2E_VISUAL_SNAPSHOTS=true npx playwright test tests/visual-and-a11y.spec.ts --update-snapshots
```

When baseline snapshots exist (or when `E2E_VISUAL_SNAPSHOTS=true` is set), `toHaveScreenshot()` enforces strict visual diff checks.
