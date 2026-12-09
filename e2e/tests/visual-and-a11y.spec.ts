import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  FIXED_VISUAL_TIME,
  assertNoHorizontalOverflow,
  attachErrorGate,
  buildDeterministicClients,
  captureVisualSnapshot,
  gotoHydrated,
  loginAsAdmin,
  measureContrastRatio,
  setLocaleCookie,
  setThemeCookie,
} from "./helpers";

test.describe("Visual regression, CSS tokens, WCAG AA, responsive & i18n", () => {
  test("compiled Tailwind opacity tokens, mobile sticky nav (14px root), time-normalized RX/TX math, null-gap safety, single-request search & charts", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    let totalClientRequests = 0;
    let phase: "baseline" | "cached-repeat" | "rate" | "null-gap" | "recovered" =
      "baseline";
    let phaseTicks = 0;
    let serverSnapshotAt = 1_700_000_000_000;
    let lastWgTx = 500_000_000;
    let lastWgRx = 100_000_000;
    let lastS5Tx = 80_000_000;
    let lastS5Rx = 20_000_000;
    const filterParamCalls: string[] = [];
    let expireHandshakes = false;
    const baseClients = buildDeterministicClients(new Date().toISOString());

    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      totalClientRequests++;
      phaseTicks++;
      const filter = (url.searchParams.get("filter") || "").trim();
      if (filter) {
        filterParamCalls.push(filter);
      }

      if (phase === "rate") {
        // Exact 1000ms server snapshot delta: +3000 B/s down, +1000 B/s up
        serverSnapshotAt += 1000;
        lastWgTx += 2500;
        lastWgRx += 750;
        lastS5Tx += 500;
        lastS5Rx += 250;
      } else if (phase === "null-gap") {
        serverSnapshotAt += 1000;
      } else if (phase === "recovered") {
        // Exact 1000ms server snapshot delta after gap (+100 B down, +40 B up)
        serverSnapshotAt += 1000;
        lastWgTx += 100;
        lastWgRx += 40;
      }
      // In "baseline" and "cached-repeat", serverSnapshotAt stays unchanged (simulating 500ms backend cache)

      const staleIso = new Date(Date.now() - 4 * 60 * 1000).toISOString();
      const payload = baseClients.map((c) => {
        const base = expireHandshakes
          ? { ...c, latestHandshakeAt: staleIso }
          : c;
        if (!c.enabled) return { ...base, runtimeSampledAt: serverSnapshotAt };
        const isWg = c.preset.mode === "WIREGUARD";

        if (phase === "null-gap" && isWg) {
          return {
            ...base,
            transferTx: null,
            transferRx: null,
            runtimeSampledAt: serverSnapshotAt,
          };
        }
        return {
          ...base,
          transferTx: isWg ? lastWgTx : lastS5Tx,
          transferRx: isWg ? lastWgRx : lastS5Rx,
          runtimeSampledAt: serverSnapshotAt,
        };
      });

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await gotoHydrated(page, `${BASE_URL}/`);
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeVisible({ timeout: 30_000 });

    const summarySection = page.locator("main > section").first();
    const statCards = summarySection.locator("> div");

    // F1: Cached repeat (same serverSnapshotAt) keeps 0 B/s without moving baseline
    phase = "cached-repeat";
    phaseTicks = 0;
    await expect.poll(() => phaseTicks, { timeout: 6000 }).toBeGreaterThanOrEqual(1);
    await expect(statCards.nth(2)).toContainText("0 B/s");

    // Advance to rate phase (+3000 B/s down, +1000 B/s up over exact 1000ms server snapshot delta)
    phase = "rate";
    phaseTicks = 0;
    await expect(statCards.nth(2)).toContainText("3 KB/s", { timeout: 10_000 });
    await expect(statCards.nth(3)).toContainText("1 KB/s");

    // D2: Trigger null counter gap for WG peer, then verify IMMEDIATELY on first recovered tick (no spike)
    phase = "null-gap";
    phaseTicks = 0;
    await expect.poll(() => phaseTicks, { timeout: 6000 }).toBeGreaterThanOrEqual(1);

    phase = "recovered";
    phaseTicks = 0;
    await expect.poll(() => phaseTicks, { timeout: 6000 }).toBeGreaterThanOrEqual(1);
    await expect(statCards.nth(2)).not.toContainText("MB/s");
    await expect(statCards.nth(3)).not.toContainText("MB/s");
    await expect(statCards.nth(2)).toContainText(/(?:50|100)\s*B\/s/);

    // 1. Exact numerical StatStrip assertions:
    // Total=3, Enabled=2/3, Online=2 (disabled-stale-peer excluded), WG 1/2 · S5 1/1
    // Download = 580 MB (500 + 80), Upload = 120 MB (100 + 20)
    await expect(statCards.nth(0)).toContainText("3");
    await expect(statCards.nth(0)).toContainText("2/3");
    await expect(statCards.nth(1)).toContainText("2");
    await expect(statCards.nth(1)).toContainText("WG 1/2 · S5 1/1");
    await expect(statCards.nth(1)).toHaveAttribute("title", /3 minutes/i);
    await expect(statCards.nth(2)).toContainText("Download");
    await expect(statCards.nth(2)).not.toContainText("Download:");
    await expect(statCards.nth(2)).toContainText("580 MB");
    await expect(statCards.nth(3)).toContainText("Upload");
    await expect(statCards.nth(3)).not.toContainText("Upload:");
    await expect(statCards.nth(3)).toContainText("120 MB");

    // Per-client RX/TX direction on the first card (500 MB download, 100 MB upload)
    const firstRow = page.locator(".divide-y > div").first();
    await expect(firstRow).toContainText("500 MB");
    await expect(firstRow).toContainText("100 MB");

    // 2. Single-request search (R3), SQL LIKE wildcard parity (F3) & filter visibility across route return (D3)
    const requestsBeforeSearch = totalClientRequests;
    const searchInput = page.locator('input[placeholder*="Search" i]');
    await searchInput.fill("socks5%peer");
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeHidden();
    await expect(
      page.getByText("socks5-proxy-peer", { exact: true }),
    ).toBeVisible();
    await searchInput.fill("10.8._.3");
    await expect(
      page.getByText("socks5-proxy-peer", { exact: true }),
    ).toBeVisible();
    await searchInput.fill("socks5");
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeHidden();
    await expect(
      page.getByText("socks5-proxy-peer", { exact: true }),
    ).toBeVisible();
    // Derived from canonical snapshot: zero ?filter= requests and no extra burst
    expect(filterParamCalls).toEqual([]);
    expect(totalClientRequests - requestsBeforeSearch).toBeLessThanOrEqual(1);
    await expect(statCards.nth(0)).toContainText("3");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "1 / 3" }),
    ).toBeVisible();

    // Navigate away to /me and return to / via SPA nav: filter input & clear button stay visible (D3)
    await page.locator('nav a[href="/me"]').click();
    await expect(page).toHaveURL(/\/me$/);
    await page.locator('nav a[href="/"]').click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(searchInput).toHaveValue("socks5");
    await expect(page.getByRole("button", { name: /clear search/i })).toBeVisible();
    await expect(
      page.locator("h2 .hr-pill", { hasText: "1 / 3" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /clear search/i }).click();
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeVisible();

    // 3. Online window expiration (> 3 min transitions Online -> Offline, R5/S3)
    expireHandshakes = true;
    await expect(statCards.nth(1)).toContainText("Offline", { timeout: 6000 });
    await expect(statCards.nth(1)).toContainText("WG 0/2 · S5 0/1");
    expireHandshakes = false;
    await expect(statCards.nth(1)).toContainText("Online", { timeout: 6000 });

    // 4. Compiled Tailwind opacity modifiers in real computed styles
    const headerBg = await page
      .locator("header")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(
      headerBg,
      "Sticky header bg-canvas/95 must not compile to transparent",
    ).not.toBe("rgba(0, 0, 0, 0)");
    expect(headerBg).toMatch(/0\.95/);

    const offlineDotBg = await page
      .locator(".divide-y > div")
      .filter({ hasText: "disabled-stale-peer" })
      .locator("[class*='bg-ink-4/70']")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(
      offlineDotBg,
      "Offline dot bg-ink-4/70 must be visibly filled",
    ).not.toBe("rgba(0, 0, 0, 0)");

    // 5. Charts visibility on desktop (sm:h-14 = 3.5rem = 49px at 14px root)
    await page.getByRole("button", { name: /charts/i }).click();
    const chartContainer = page.locator(".h-24.sm\\:h-14").first();
    await expect(chartContainer).toBeVisible();
    const desktopChartBox = await chartContainer.boundingBox();
    expect(desktopChartBox?.height ?? 0).toBeGreaterThanOrEqual(48);

    // 6. Mobile 375x812: root font-size is 14px -> h-16 === top-16 === 56px
    await page.setViewportSize({ width: 375, height: 812 });
    const navAlignment = await page.evaluate(() => {
      const rootFontSize = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const header = document.querySelector("header");
      const nav = document.querySelector("nav");
      return {
        rootFontSize,
        headerHeight: header?.getBoundingClientRect().height ?? 0,
        navTop: nav ? parseFloat(getComputedStyle(nav).top) : -1,
      };
    });
    expect(navAlignment.rootFontSize).toBe(14);
    expect(Math.round(navAlignment.headerHeight)).toBe(56);
    expect(Math.round(navAlignment.navTop)).toBe(56);

    // Mobile chart height: h-24 = 6rem = 84px at 14px root
    const mobileChartBox = await chartContainer.boundingBox();
    expect(mobileChartBox?.height ?? 0).toBeGreaterThanOrEqual(82);
    await assertNoHorizontalOverflow(page);

    // Toggle charts back off and verify they unmount cleanly before tablet resize
    await page.getByRole("button", { name: /charts/i }).click();
    await expect(chartContainer).toBeHidden();

    // Tablet 768x1024 overflow check
    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page);

    // 7. Interactive semantics: zero nested role="button", all visible buttons named
    const semanticViolations = await page.evaluate(() => {
      const nested = document.querySelectorAll(
        'a [role="button"], button [role="button"]',
      ).length;
      const unnamedButtons: string[] = [];
      for (const btn of Array.from(document.querySelectorAll("button"))) {
        const style = getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const name = (
          btn.getAttribute("aria-label") ||
          btn.getAttribute("title") ||
          btn.textContent ||
          ""
        ).trim();
        if (!name) {
          unnamedButtons.push(btn.outerHTML.slice(0, 120));
        }
      }
      return { nested, unnamedButtons };
    });
    expect(semanticViolations.nested).toBe(0);
    expect(semanticViolations.unnamedButtons).toEqual([]);

    errors.assertClean();
  });

  test("audit regressions: D4 error/stale/401 recovery, D5 64-char preset at 320px, D6 mobile menu a11y + keyboard, D7 reduced motion", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    const longPresetName = "W".repeat(64);
    const clients = buildDeterministicClients(new Date().toISOString());
    clients[0].preset = {
      id: 99,
      name: longPresetName,
      mode: "WIREGUARD",
      isDefault: false,
    };

    let mode: "fail-500" | "slow-fail-500" | "ok" | "fail-503" | "fail-401" =
      "fail-500";
    let okTicks = 0;
    let slowRetryObserved = false;
    let releaseSlowRetry: (() => void) | null = null;

    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      if (mode === "fail-500") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Simulated initial error" }),
        });
        return;
      }
      if (mode === "slow-fail-500") {
        slowRetryObserved = true;
        await new Promise<void>((resolve) => {
          releaseSlowRetry = resolve;
        });
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Simulated initial error" }),
        });
        return;
      }
      if (mode === "fail-503") {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "Simulated backend outage" }),
        });
        return;
      }
      if (mode === "fail-401") {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ message: "Session expired" }),
        });
        return;
      }

      okTicks++;
      const payload = clients.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              transferTx: c.transferTx + okTicks * 2000,
              transferRx: c.transferRx + okTicks * 500,
            }
          : c,
      );
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    // D4.1 + F4: Initial load fails -> shows error alert with Retry, and keeps alert visible during delayed background retry
    await errors.allowErrors(
      [/status of 500/i, /Failed to load resource/i],
      async () => {
        await gotoHydrated(page, `${BASE_URL}/`);
        const alert = page.locator('[role="alert"]');
        await expect(alert).toBeVisible();
        await expect(alert).toContainText(/failed to load clients/i);
        await expect(page.getByText("Loading...")).toHaveCount(0);

        // Hold next automatic background poll: alert & Retry button must stay visible (F4)
        mode = "slow-fail-500";
        await expect
          .poll(() => slowRetryObserved, { timeout: 6000 })
          .toBe(true);
        await expect(alert).toBeVisible();
        await expect(alert).toContainText(/failed to load clients/i);
        await expect(page.getByText("Loading...")).toHaveCount(0);
        await expect(alert.getByRole("button", { name: /retry/i })).toBeDisabled();

        // Release slow retry as 500 so alert stays visible & Retry re-enables, then recover via manual Retry click
        mode = "fail-500";
        releaseSlowRetry?.();
        await expect(
          alert.getByRole("button", { name: /retry/i }),
        ).toBeEnabled();
        mode = "ok";
        await alert.getByRole("button", { name: /retry/i }).click();
        await expect(
          page.getByText("client_with_very_long_32char_nam", { exact: true }),
        ).toBeVisible();
      },
      { allow5xxUrl: /\/api\/client$/ },
    );

    // D4.2: Subsequent poll fails -> keeps snapshot + displays stale warning with timestamp & Retry
    await errors.allowErrors(
      [/status of 503/i, /Failed to load resource/i],
      async () => {
        mode = "fail-503";
        const staleBanner = page.locator('[role="status"]');
        await expect(staleBanner).toBeVisible({ timeout: 6000 });
        await expect(staleBanner).toContainText(/unable to refresh/i);
        await expect(staleBanner).toContainText(/updated/i);
        await expect(
          page.getByText("client_with_very_long_32char_nam", { exact: true }),
        ).toBeVisible();

        mode = "ok";
        await staleBanner.getByRole("button", { name: /retry/i }).click();
        await expect(staleBanner).toBeHidden();
      },
      { allow5xxUrl: /\/api\/client$/ },
    );

    // D5: 64-char preset name at 320px viewport must stay inside its card row without clipping
    await page.setViewportSize({ width: 320, height: 700 });
    const firstRow = page.locator(".divide-y > div").first();
    const presetBadge = firstRow.getByText(longPresetName, { exact: true });
    await expect(presetBadge).toBeVisible();
    const bounds = await Promise.all([
      firstRow.boundingBox(),
      presetBadge.boundingBox(),
      presetBadge.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      })),
    ]);
    expect(bounds[0]).not.toBeNull();
    expect(bounds[1]).not.toBeNull();
    expect(bounds[1]!.x + bounds[1]!.width).toBeLessThanOrEqual(
      bounds[0]!.x + bounds[0]!.width + 1,
    );
    expect(bounds[2].scrollWidth).toBeLessThanOrEqual(
      bounds[2].clientWidth + 1,
    );
    await assertNoHorizontalOverflow(page);

    // D6: Mobile 375px account menu button has localized accessible name (not initials) + keyboard nav
    await page.setViewportSize({ width: 375, height: 812 });
    const userMenuBtn = page.getByRole("button", {
      name: /account menu:/i,
    });
    await expect(userMenuBtn).toBeVisible();
    await expect(userMenuBtn.locator('[aria-hidden="true"]').first()).toBeVisible();

    await userMenuBtn.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(userMenuBtn).toBeFocused();

    // D7: prefers-reduced-motion: reduce disables ping, pulse, and dialog pop animations
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(() => okTicks, { timeout: 6000 }).toBeGreaterThanOrEqual(2);

    const statusDotAnim = await page
      .locator(".hr-status-dot-ok")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(statusDotAnim).toBe("none");

    const pingAnimations = await page
      .locator("[class*='motion-safe:animate-ping']")
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
    expect(pingAnimations.length).toBeGreaterThan(0);
    for (const anim of pingAnimations) {
      expect(anim).toBe("none");
    }

    await page.getByRole("button", { name: /^new$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const dialogAnim = await dialog.evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(dialogAnim).toBe("none");
    const overlayAnim = await page
      .locator(".hr-overlay")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(overlayAnim).toBe("none");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Popover/dropdown animation disabled under reduced motion
    await userMenuBtn.click();
    const reducedMenu = page.getByRole("menu");
    await expect(reducedMenu).toBeVisible();
    const menuAnim = await reducedMenu.evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(menuAnim).toBe("none");
    await page.keyboard.press("Escape");
    await expect(reducedMenu).toBeHidden();

    // ThemeSwitch must skip hr-theme-transition under reduced motion
    const themeBtn = page
      .locator("header button.hr-icon-btn")
      .filter({ hasNotText: /chart/i })
      .last();
    await themeBtn.click();
    const hasReducedThemeClass = await page.evaluate(() =>
      document.documentElement.classList.contains("hr-theme-transition"),
    );
    expect(hasReducedThemeClass).toBe(false);

    // Restore standard motion and verify motion tokens + transient theme-transition cleanup
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const motionTokensMs = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      const toMs = (raw: string) => {
        const v = raw.trim();
        if (v.endsWith("ms")) return Math.round(parseFloat(v));
        if (v.endsWith("s")) return Math.round(parseFloat(v) * 1000);
        return NaN;
      };
      return {
        fast: toMs(style.getPropertyValue("--motion-fast")),
        base: toMs(style.getPropertyValue("--motion-base")),
        slow: toMs(style.getPropertyValue("--motion-slow")),
      };
    });
    expect(motionTokensMs).toEqual({
      fast: 120,
      base: 180,
      slow: 220,
    });

    await themeBtn.click();
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            document.documentElement.classList.contains("hr-theme-transition"),
          ),
        { timeout: 2000 },
      )
      .toBe(false);
    await setThemeCookie(page, "light", BASE_URL);

    // D4.3: 401 session expiry clears store and redirects to /login
    await errors.allowErrors(
      [/status of 401/i, /Failed to load resource/i],
      async () => {
        await page.route("**/api/session", async (route) => {
          if (route.request().method() === "GET") {
            await route.fulfill({
              status: 401,
              contentType: "application/json",
              body: JSON.stringify({ message: "Not authenticated" }),
            });
            return;
          }
          await route.continue();
        });
        mode = "fail-401";
        await expect(page).toHaveURL(/\/login$/, { timeout: 6000 });
        await page.unroute("**/api/session");
      },
    );

    errors.assertClean();
  });

  test("WCAG AA contrast (>= 4.5:1) for key UI tokens in light and dark themes", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    for (const theme of ["light", "dark"] as const) {
      await setThemeCookie(page, theme, BASE_URL);
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      if (theme === "dark") {
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      } else {
        await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      }
      await expect(page.locator("main")).toBeVisible();

      const checks = [
        { name: "brand accent-ink", sel: "header .text-accent-ink" },
        { name: "primary CTA button", sel: "button.bg-accent, span.bg-accent" },
        { name: "muted text-ink-3", sel: "main .text-ink-3" },
        { name: "footer text-ink-3", sel: "footer p" },
      ];

      for (const check of checks) {
        const res = await measureContrastRatio(page, check.sel);
        expect(
          res.ratio,
          `[${theme}] ${check.name} (${check.sel}) contrast ${res.ratio}:1 (${res.fg} on ${res.bg}) must be >= 4.5`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    await setThemeCookie(page, "light", BASE_URL);
    errors.assertClean();
  });

  test("multi-locale integrity (ru, zh-CN, de), localized LastSeen (S3) and 320px overflow", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await loginAsAdmin(page);

    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const seeded = buildDeterministicClients(fiveMinAgo);
    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(seeded),
      });
    });

    await gotoHydrated(page, `${BASE_URL}/`);

    async function selectLanguage(optionName: string) {
      const trigger = page.locator('header button[role="combobox"]');
      await expect(trigger).toBeVisible();
      await trigger.click();
      await page.getByRole("option", { name: optionName, exact: true }).click();
    }

    // Russian: 2FA Disabled = Отключено, Скачано/Отправлено without colons, localized LastSeen (мин)
    await selectLanguage("Русский");
    const summaryRu = page.locator("main > section").first();
    await expect(summaryRu).toContainText("Скачано");
    await expect(summaryRu).toContainText("Отправлено");
    await expect(summaryRu).not.toContainText("Скачано:");
    await expect(summaryRu).not.toContainText("Отправлено:");
    await expect(page.locator(".divide-y > div").first()).toContainText(/мин/i);

    await page.locator('nav a[href="/me"]').click();
    await expect(page).toHaveURL(/\/me$/);
    const twoFaRu = page
      .locator("h3", { hasText: /двухфакторн/i })
      .locator("..");
    await expect(twoFaRu).toContainText("Отключено");
    await expect(twoFaRu).not.toContainText("Офлайн");

    // Simplified Chinese: no fullwidth colon ： in StatStrip labels, 已禁用 on /me, localized LastSeen (分钟前)
    await selectLanguage("简体中文");
    await expect(page.locator("main")).toContainText("已禁用");
    await page.locator('nav a[href="/"]').click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    const summaryZh = page.locator("main > section").first();
    await expect(summaryZh).toContainText("下载");
    await expect(summaryZh).toContainText("上传");
    await expect(summaryZh).not.toContainText("：");
    await expect(page.locator(".divide-y > div").first()).toContainText("分钟前");

    // German on narrow mobile 320x700 and 375x812: zero horizontal overflow + localized LastSeen
    await selectLanguage("Deutsch");
    await expect(page.locator(".divide-y > div").first()).toContainText(
      /Minuten/i,
    );
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(page.locator("main")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page);

    await selectLanguage("English");
    errors.assertClean();
  });

  test("visual regression snapshots (light/dark × desktop/mobile)", async ({
    page,
  }, testInfo) => {
    const errors = attachErrorGate(page);

    // Fix browser clock so relative timestamps and copyright years are deterministic
    await page.clock.setFixedTime(FIXED_VISUAL_TIME);

    // Freeze /api/information deterministically for reproducible footer snapshots (R6)
    await page.route("**/api/information", async (route) => {
      const res = await route.fetch();
      const json = await res.json();
      if (json && typeof json === "object") {
        json.latestRelease = null;
      }
      await route.fulfill({
        status: res.status(),
        contentType: "application/json",
        body: JSON.stringify(json),
      });
    });

    await setLocaleCookie(page, "en", BASE_URL);

    // Login page (light & dark desktop)
    await page.setViewportSize({ width: 1280, height: 800 });
    await setThemeCookie(page, "light", BASE_URL);
    await page.goto(`${BASE_URL}/login`, { waitUntil: "load" });
    await expect(page.locator("#login-username")).toBeVisible();
    await captureVisualSnapshot(page, testInfo, "login-light-desktop");

    await setThemeCookie(page, "dark", BASE_URL);
    await page.goto(`${BASE_URL}/login`, { waitUntil: "load" });
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await captureVisualSnapshot(page, testInfo, "login-dark-desktop");

    // Login and stub deterministic clients for stable visual diffs
    await setThemeCookie(page, "light", BASE_URL);
    await loginAsAdmin(page);

    const clients = buildDeterministicClients(FIXED_VISUAL_TIME.toISOString());
    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(clients),
      });
    });

    const pagesToCapture = [
      { slug: "clients", path: "/", ready: "client_with_very_long_32char_nam" },
      {
        slug: "admin-general",
        path: "/admin/general",
        ready: "Session Timeout",
      },
      { slug: "me", path: "/me", ready: "@admin" },
    ];

    for (const theme of ["light", "dark"] as const) {
      await setThemeCookie(page, theme, BASE_URL);

      await page.setViewportSize({ width: 1280, height: 800 });
      for (const target of pagesToCapture) {
        await page.goto(`${BASE_URL}${target.path}`, { waitUntil: "load" });
        if (theme === "dark") {
          await expect(page.locator("html")).toHaveClass(/\bdark\b/);
        } else {
          await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
        }
        await expect(page.locator("main")).toContainText(target.ready);
        await assertNoHorizontalOverflow(page);
        await captureVisualSnapshot(
          page,
          testInfo,
          `${target.slug}-${theme}-desktop`,
        );
      }

      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
      await expect(page.locator("main")).toContainText(
        "client_with_very_long_32char_nam",
      );
      await assertNoHorizontalOverflow(page);
      await captureVisualSnapshot(page, testInfo, `clients-${theme}-mobile`);
    }

    await setThemeCookie(page, "light", BASE_URL);
    errors.assertClean();
  });

  test("G1 & G2 regressions: pathological separated wildcards do not block main thread and legacy Unicode names match libSQL semantics", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    const template = buildDeterministicClients(new Date().toISOString())[0];
    const clients = [
      // 10 clients with valid 32-char `a` names (each previously took ~900ms+ with backtracking RegExp)
      ...Array.from({ length: 10 }, (_, idx) => ({
        ...template,
        id: 100 + idx,
        name: idx === 0 ? "a".repeat(32) : `${"a".repeat(31)}${idx % 10}`,
        ipv4Address: `10.8.1.${10 + idx}`,
        ipv6Address: `fdcc:ad94::10${idx}`,
        runtimeSampledAt: 1_700_000_000_000,
      })),
      {
        ...template,
        id: 201,
        name: "Écho",
        ipv4Address: "10.8.1.40",
        ipv6Address: "fdcc:ad94::40",
        runtimeSampledAt: 1_700_000_000_000,
      },
      {
        ...template,
        id: 202,
        name: "A😀B",
        ipv4Address: "10.8.1.50",
        ipv6Address: "fdcc:ad94::50",
        runtimeSampledAt: 1_700_000_000_000,
      },
    ];

    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(clients),
      });
    });

    await gotoHydrated(page, `${BASE_URL}/`);
    await expect(page.getByText("a".repeat(32), { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    const searchInput = page.locator('input[placeholder*="Search" i]');

    // G1: Measure synchronous input dispatch + Vue re-render + animation frame on pathological separated wildcards
    const pathological = "a%".repeat(15) + "b";
    const mainThreadMs = await searchInput.evaluate(
      (el, query) =>
        new Promise<number>((resolve) => {
          const input = el as HTMLInputElement;
          const started = performance.now();
          input.value = query;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve(performance.now() - started);
            });
          });
        }),
      pathological,
    );
    expect(
      mainThreadMs,
      `Pathological SQL LIKE query blocked main thread for ${mainThreadMs.toFixed(1)}ms`,
    ).toBeLessThan(500);
    await expect(
      page.locator("h2 .hr-pill", { hasText: "0 / 12" }),
    ).toBeVisible();

    // Positive match with separated wildcards
    await searchInput.fill("a%".repeat(11));
    await expect(
      page.locator("h2 .hr-pill", { hasText: "10 / 12" }),
    ).toBeVisible();

    // G2: ASCII-only case folding on legacy Unicode name `Écho`
    await searchInput.fill("écho");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "0 / 12" }),
    ).toBeVisible();
    await searchInput.fill("Écho");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "1 / 12" }),
    ).toBeVisible();
    await expect(page.getByText("Écho", { exact: true })).toBeVisible();

    // G2: `_` matches a single Unicode code point (`😀` is 1 code point, 2 UTF-16 code units)
    await searchInput.fill("A_B");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "1 / 12" }),
    ).toBeVisible();
    await expect(page.getByText("A😀B", { exact: true })).toBeVisible();

    await searchInput.fill("A__B");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "0 / 12" }),
    ).toBeVisible();

    await searchInput.fill("a_b");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "1 / 12" }),
    ).toBeVisible();

    errors.assertClean();
  });
});
