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

    // M7: ThemeSwitch lifecycle — reduced motion skips class, standard motion starts + cleans up,
    // rapid consecutive toggles stay clean, and unmount cleans up immediately
    const themeBtn = page
      .locator("header button.hr-icon-btn")
      .filter({ hasNotText: /chart/i })
      .last();

    await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      const log = {
        added: 0,
        removed: 0,
        activeBodyTransition: "",
        activePanelTransition: "",
        prevHadClass: document.documentElement.classList.contains(
          "hr-theme-transition",
        ),
      };
      const obs = new MutationObserver(() => {
        const has = document.documentElement.classList.contains(
          "hr-theme-transition",
        );
        if (has && !log.prevHadClass) {
          log.added++;
          log.activeBodyTransition = getComputedStyle(document.body).transition;
          const panel = document.querySelector(".hr-panel");
          log.activePanelTransition = panel
            ? getComputedStyle(panel).transition
            : "";
        } else if (!has && log.prevHadClass) {
          log.removed++;
        }
        log.prevHadClass = has;
      });
      obs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
      win.__themeTransitionLog = log;
      win.__themeTransitionObs = obs;
    });

    await themeBtn.click();
    const reducedLog = await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      const log = win.__themeTransitionLog as {
        added: number;
        removed: number;
      };
      return {
        added: log.added,
        hasClass: document.documentElement.classList.contains(
          "hr-theme-transition",
        ),
      };
    });
    expect(reducedLog.added).toBe(0);
    expect(reducedLog.hasClass).toBe(false);

    // Restore standard motion and verify motion tokens + start & cleanup of theme crossfade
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
          page.evaluate(() => {
            const win = window as unknown as Record<string, unknown>;
            const log = win.__themeTransitionLog as {
              added: number;
              removed: number;
              activeBodyTransition: string;
              activePanelTransition: string;
            };
            return {
              added: log.added,
              removed: log.removed,
              hasClass: document.documentElement.classList.contains(
                "hr-theme-transition",
              ),
              activeBodyTransition: log.activeBodyTransition,
              activePanelTransition: log.activePanelTransition,
            };
          }),
        { timeout: 2000 },
      )
      .toMatchObject({
        added: 1,
        removed: 1,
        hasClass: false,
      });

    const transitionStyles = await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      const log = win.__themeTransitionLog as {
        activeBodyTransition: string;
        activePanelTransition: string;
      };
      return {
        body: log.activeBodyTransition,
        panel: log.activePanelTransition,
      };
    });
    expect(transitionStyles.body).toContain("background-color");
    expect(transitionStyles.panel).toContain("background-color");

    // Rapid consecutive theme toggles must not leak hr-theme-transition or prematurely clear
    // Trigger 3 rapid clicks in-page (0ms, 40ms, 80ms) so CI RPC latency cannot exceed the 220ms window
    await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      const log = win.__themeTransitionLog as {
        added: number;
        removed: number;
      };
      log.added = 0;
      log.removed = 0;
    });
    await themeBtn.evaluate((el) => {
      const btn = el as HTMLButtonElement;
      btn.click();
      setTimeout(() => btn.click(), 40);
      setTimeout(() => btn.click(), 80);
    });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const win = window as unknown as Record<string, unknown>;
            const log = win.__themeTransitionLog as {
              added: number;
              removed: number;
            };
            return {
              added: log.added,
              removed: log.removed,
              hasClass: document.documentElement.classList.contains(
                "hr-theme-transition",
              ),
            };
          }),
        { timeout: 2000 },
      )
      .toEqual({
        added: 1,
        removed: 1,
        hasClass: false,
      });

    // Unmount cleanup: trigger theme switch, immediately transition to /login (unmounting logged-in HeaderThemeSwitch)
    await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      const log = win.__themeTransitionLog as {
        added: number;
        removed: number;
      };
      log.added = 0;
      log.removed = 0;
    });

    // D4.3 + M7 unmount: 401 session expiry redirects to /login while theme transition is active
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
        await themeBtn.click();
        mode = "fail-401";
        await expect(page).toHaveURL(/\/login$/, { timeout: 6000 });
        const unmountLog = await page.evaluate(() => {
          const win = window as unknown as Record<string, unknown>;
          const obs = win.__themeTransitionObs as MutationObserver | undefined;
          obs?.disconnect();
          const log = win.__themeTransitionLog as {
            added: number;
            removed: number;
          };
          return {
            added: log.added,
            removed: log.removed,
            hasClass: document.documentElement.classList.contains(
              "hr-theme-transition",
            ),
          };
        });
        expect(unmountLog.added).toBeGreaterThanOrEqual(1);
        expect(unmountLog.removed).toBeGreaterThanOrEqual(1);
        expect(unmountLog.hasClass).toBe(false);
        await page.unroute("**/api/session");
      },
    );
    await setThemeCookie(page, "light", BASE_URL);

    errors.assertClean();
  });

  test("WCAG AA contrast (>= 4.5:1) for key UI tokens and disabled client cards in light and dark themes (M3)", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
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

    for (const theme of ["light", "dark"] as const) {
      await setThemeCookie(page, theme, BASE_URL);
      await gotoHydrated(page, `${BASE_URL}/`);
      if (theme === "dark") {
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      } else {
        await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      }
      await expect(
        page.getByText("disabled-stale-peer", { exact: true }),
      ).toBeVisible();

      // M3: Disabled card must NOT dim via card-wide opacity; must show semantic Disabled indicator
      const disabledRow = page
        .locator(".hr-client-list > div")
        .filter({ hasText: "disabled-stale-peer" })
        .first();
      const disabledCardRoot = disabledRow.locator("> div").first();
      await expect(disabledCardRoot).toContainText("Disabled");
      const cardOpacity = await disabledCardRoot.evaluate((el) =>
        parseFloat(getComputedStyle(el).opacity),
      );
      expect(cardOpacity).toBe(1);

      // Mark disabled card for targeted composited contrast checks
      await disabledCardRoot.evaluate((el) => {
        el.setAttribute("data-e2e-disabled-card", "true");
      });

      const checks = [
        { name: "brand accent-ink", sel: "header .text-accent-ink" },
        { name: "primary CTA button", sel: "button.bg-accent, span.bg-accent" },
        { name: "muted text-ink-3", sel: "main .text-ink-3" },
        { name: "footer text-ink-3", sel: "footer p" },
        {
          name: "disabled card name",
          sel: '[data-e2e-disabled-card="true"] a',
        },
        {
          name: "disabled card badge",
          sel: '[data-e2e-disabled-card="true"] .hr-pill',
        },
        {
          name: "disabled card IP address",
          sel: '[data-e2e-disabled-card="true"] .font-mono',
        },
        {
          name: "disabled card metadata (text-ink-3)",
          sel: '[data-e2e-disabled-card="true"] .text-ink-3',
        },
        {
          name: "disabled card expiry (text-ink-4)",
          sel: '[data-e2e-disabled-card="true"] .text-ink-4',
        },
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

    // G1 / M6: Algorithmic complexity is covered deterministically in unit tests;
    // here verify UI correctness and baseline-controlled synchronous Vue flush responsiveness
    // (without double-rAF CI compositor scheduling jitter).
    const measureSyncFilterFlush = async (query: string) =>
      searchInput.evaluate(async (el, q) => {
        const input = el as HTMLInputElement;
        const started = performance.now();
        input.value = q;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        // Wait for Vue's microtask flush (Pinia computed + DOM patch)
        await Promise.resolve();
        await Promise.resolve();
        const elapsedMs = performance.now() - started;
        const badgeText =
          document.querySelector("h2 .hr-pill")?.textContent?.trim() ?? "";
        return { elapsedMs, badgeText };
      }, query);

    // Baseline: literal non-matching query (same 12 -> 0 DOM transition)
    const baseline = await measureSyncFilterFlush("nonexistent");
    expect(baseline.badgeText).toBe("0 / 12");

    // Reset back to full 12 rows before testing pathological separated wildcards
    await searchInput.fill("");
    await expect(
      page.locator("h2 .hr-pill", { hasText: /^12$/ }),
    ).toBeVisible();

    const pathological = "a%".repeat(15) + "b";
    const pathologicalRes = await measureSyncFilterFlush(pathological);
    expect(pathologicalRes.badgeText).toBe("0 / 12");
    expect(
      pathologicalRes.elapsedMs - baseline.elapsedMs,
      `Pathological query overhead over literal baseline was ${(pathologicalRes.elapsedMs - baseline.elapsedMs).toFixed(1)}ms (pathological=${pathologicalRes.elapsedMs.toFixed(1)}ms, baseline=${baseline.elapsedMs.toFixed(1)}ms)`,
    ).toBeLessThan(250);
    await expect(
      page.locator("h2 .hr-pill", { hasText: "0 / 12" }),
    ).toBeVisible();

    // Positive match with separated wildcards (verifies immediate interactive responsiveness)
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

  test("M1, M2, M4 & M5 regressions: Clear Search geometry, bounded theme transitions on 100 clients, toast swipe-end and tooltip state", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await setThemeCookie(page, "light", BASE_URL);

    // M4: Toast swipe-end animation starts from --radix-toast-swipe-end-x without snapping back
    await gotoHydrated(page, `${BASE_URL}/login`);
    await errors.allowErrors(
      [/status of 401/i, /Failed to load resource/i],
      async () => {
        await page.locator("#login-username").fill("admin");
        await page.locator("#login-password").fill("wrong-password-m4-test");
        const invalidResp = page.waitForResponse(
          (res) =>
            res.url().includes("/api/session") &&
            res.request().method() === "POST" &&
            res.status() === 401,
        );
        await page.locator('button[type="submit"]').click();
        await invalidResp;
      },
    );

    const toast = page.locator(".hr-toast[data-state='open']").first();
    await expect(toast).toBeVisible();
    // Wait for hr-toast-in enter animation to finish before swiping
    await toast.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
    });
    const initialToastBox = await toast.boundingBox();
    expect(initialToastBox).not.toBeNull();

    // Observe swipe-end synchronously so we capture animationName & rect before unmount
    await toast.evaluate((el) => {
      const win = window as unknown as Record<string, unknown>;
      const capture: {
        swipeEndObserved: boolean;
        swipeEndXVar: number;
        animationName: string;
        rectXAtEnd: number;
      } = {
        swipeEndObserved: false,
        swipeEndXVar: 0,
        animationName: "",
        rectXAtEnd: 0,
      };
      const obs = new MutationObserver(() => {
        if (
          el.getAttribute("data-swipe") === "end" &&
          !capture.swipeEndObserved
        ) {
          capture.swipeEndObserved = true;
          capture.swipeEndXVar = parseFloat(
            el.style.getPropertyValue("--radix-toast-swipe-end-x") || "0",
          );
          capture.animationName = getComputedStyle(el).animationName;
          capture.rectXAtEnd = el.getBoundingClientRect().x;
          obs.disconnect();
        }
      });
      obs.observe(el, {
        attributes: true,
        attributeFilter: ["data-swipe", "data-state"],
      });
      win.__toastSwipeCapture = capture;
    });

    const startX = initialToastBox!.x + initialToastBox!.width / 2;
    const startY = initialToastBox!.y + initialToastBox!.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 45, startY, { steps: 5 });
    await page.mouse.move(startX + 95, startY, { steps: 5 });
    const draggedToastBox = await toast.boundingBox();
    expect(draggedToastBox).not.toBeNull();
    expect(draggedToastBox!.x).toBeGreaterThan(initialToastBox!.x + 60);
    await page.mouse.up();

    await expect(toast).toBeHidden({ timeout: 3000 });
    const swipeCapture = await page.evaluate(() => {
      const win = window as unknown as Record<string, unknown>;
      return win.__toastSwipeCapture as {
        swipeEndObserved: boolean;
        swipeEndXVar: number;
        animationName: string;
        rectXAtEnd: number;
      };
    });
    expect(swipeCapture.swipeEndObserved).toBe(true);
    expect(swipeCapture.swipeEndXVar).toBeGreaterThan(50);
    expect(swipeCapture.animationName).toBe("hr-toast-swipe-out");
    expect(swipeCapture.rectXAtEnd).toBeGreaterThanOrEqual(
      draggedToastBox!.x - 6,
    );

    // Log in for M1, M2, and M5 checks
    await loginAsAdmin(page);

    // M5: Tooltip enters with real Radix data-state="delayed-open" / "instant-open"
    await page.locator('nav a[href="/admin"]').click();
    await expect(page).toHaveURL(/\/admin/);
    await page.locator('a[href="/admin/general"]').first().click();
    await expect(page).toHaveURL(/\/admin\/general$/);
    await expect(page.locator("main")).toContainText("Session Timeout");

    const tooltipTrigger = page
      .locator("main button")
      .filter({ has: page.locator("svg") })
      .first();
    await expect(tooltipTrigger).toBeVisible();
    await tooltipTrigger.hover();
    const tooltipContent = page.locator(".hr-popover[data-state]").first();
    await expect(tooltipContent).toBeVisible({ timeout: 3000 });
    const tooltipNormal = await tooltipContent.evaluate((el) => ({
      state: el.getAttribute("data-state"),
      animationName: getComputedStyle(el).animationName,
    }));
    expect(["delayed-open", "instant-open"]).toContain(tooltipNormal.state);
    expect(tooltipNormal.animationName).toBe("hr-popover-in");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const tooltipReducedAnim = await tooltipContent.evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(tooltipReducedAnim).toBe("none");
    await page.mouse.move(0, 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // Seed 100 clients for M1 & M2 checks
    const template = buildDeterministicClients(new Date().toISOString())[0];
    const hundredClients = Array.from({ length: 100 }, (_, idx) => ({
      ...template,
      id: 1000 + idx,
      name: `client-perf-${String(idx).padStart(3, "0")}`,
      enabled: idx % 5 !== 0,
      ipv4Address: `10.8.${Math.floor(idx / 250)}.${(idx % 250) + 2}`,
      ipv6Address: `fdcc:ad94::1:${idx + 2}`,
      runtimeSampledAt: 1_700_000_000_000,
    }));

    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(hundredClients),
      });
    });

    await gotoHydrated(page, `${BASE_URL}/`);
    await expect(
      page.getByText("client-perf-000", { exact: true }),
    ).toBeVisible({ timeout: 30_000 });

    // M1: Clear Search hit target stays centered & immobile during enter, 150ms pointer press, and reduced motion
    const searchInput = page.locator('input[placeholder*="Search" i]');
    const clearBtn = page.getByRole("button", { name: /clear search/i });

    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      await page.emulateMedia({ reducedMotion });
      await searchInput.fill("client-perf-000");
      await expect(clearBtn).toBeVisible();
      const inputBox = await searchInput.boundingBox();
      const enterBox = await clearBtn.boundingBox();
      expect(inputBox).not.toBeNull();
      expect(enterBox).not.toBeNull();
      const inputCenterY = inputBox!.y + inputBox!.height / 2;
      const enterCenterY = enterBox!.y + enterBox!.height / 2;
      expect(
        Math.abs(enterCenterY - inputCenterY),
        `[${reducedMotion}] Clear Search Y center drifted during enter`,
      ).toBeLessThanOrEqual(1.5);

      // Wait for enter transition to finish and verify stable idle geometry
      await page.waitForTimeout(160);
      const idleBox = await clearBtn.boundingBox();
      expect(idleBox).not.toBeNull();

      const idleCenterX = idleBox!.x + idleBox!.width / 2;
      const idleCenterY = idleBox!.y + idleBox!.height / 2;
      expect(Math.abs(idleCenterY - inputCenterY)).toBeLessThanOrEqual(1.5);
      expect(
        Math.abs(idleBox!.width - enterBox!.width),
        `[${reducedMotion}] Clear Search width changed from enter to idle`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(idleBox!.height - enterBox!.height),
        `[${reducedMotion}] Clear Search height changed from enter to idle`,
      ).toBeLessThanOrEqual(0.5);

      await page.mouse.move(idleCenterX, idleCenterY);
      await page.mouse.down();
      await page.waitForTimeout(150);

      const pressedBox = await clearBtn.boundingBox();
      expect(pressedBox).not.toBeNull();
      const pressedCenterX = pressedBox!.x + pressedBox!.width / 2;
      const pressedCenterY = pressedBox!.y + pressedBox!.height / 2;
      expect(
        Math.abs(pressedCenterX - idleCenterX),
        `[${reducedMotion}] Clear Search X center shifted during press`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(pressedCenterY - idleCenterY),
        `[${reducedMotion}] Clear Search Y center shifted during press`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(pressedBox!.width - idleBox!.width),
        `[${reducedMotion}] Clear Search width changed during press`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(pressedBox!.height - idleBox!.height),
        `[${reducedMotion}] Clear Search height changed during press`,
      ).toBeLessThanOrEqual(0.5);

      await page.mouse.up();
      await expect(searchInput).toHaveValue("");
      await expect(clearBtn).toBeHidden();
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // M2: Theme switch on 100 clients must crossfade only shell surfaces and NEVER spawn mass transitions on cards or SVGs.
    // Capture CSSTransition stats in-page on the first frame after `html.dark` toggles so Playwright IPC latency
    // cannot outlast the 220ms transition on busy CI runners.
    const themeBtn = page
      .locator("header button.hr-icon-btn")
      .filter({ hasNotText: /chart/i })
      .last();
    const animStatsPromise = page.evaluate(
      () =>
        new Promise<{
          totalTransitions: number;
          uniqueTargets: number;
          svgTransitions: number;
          clientListTransitions: number;
          shellSurfaceTransitions: number;
        }>((resolve) => {
          const sample = () => {
            requestAnimationFrame(() => {
              const anims = document.getAnimations();
              const transitions = anims.filter(
                (a) =>
                  typeof CSSTransition !== "undefined" &&
                  a instanceof CSSTransition,
              );
              const uniqueTargets = new Set<Element>();
              let svgTransitions = 0;
              let clientListTransitions = 0;
              let shellSurfaceTransitions = 0;
              const clientList = document.querySelector(".hr-client-list");
              const themeSwitchBtn = Array.from(
                document.querySelectorAll("header button.hr-icon-btn"),
              ).at(-1);
              for (const anim of transitions) {
                const target = (anim.effect as KeyframeEffect | null)?.target;
                if (!(target instanceof Element)) continue;
                uniqueTargets.add(target);
                if (
                  (target instanceof SVGElement || target.closest("svg")) &&
                  (!themeSwitchBtn || !themeSwitchBtn.contains(target))
                ) {
                  svgTransitions++;
                }
                if (clientList && clientList.contains(target)) {
                  clientListTransitions++;
                }
                if (
                  target === document.body ||
                  target.classList.contains("hr-theme-surface") ||
                  target.classList.contains("hr-panel")
                ) {
                  shellSurfaceTransitions++;
                }
              }
              resolve({
                totalTransitions: transitions.length,
                uniqueTargets: uniqueTargets.size,
                svgTransitions,
                clientListTransitions,
                shellSurfaceTransitions,
              });
            });
          };
          const obs = new MutationObserver(() => {
            if (!document.documentElement.classList.contains("dark")) return;
            obs.disconnect();
            sample();
          });
          obs.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["class"],
          });
        }),
    );
    await themeBtn.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    const animStats = await animStatsPromise;
    expect(
      animStats.shellSurfaceTransitions,
      "Expected shell surfaces (body/.hr-theme-surface/.hr-panel) to crossfade during theme switch",
    ).toBeGreaterThan(0);
    expect(
      animStats.uniqueTargets,
      `Theme switch animated ${animStats.uniqueTargets} distinct elements on 100 clients`,
    ).toBeLessThanOrEqual(40);
    expect(
      animStats.totalTransitions,
      `Theme switch spawned ${animStats.totalTransitions} simultaneous CSS transitions on 100 clients`,
    ).toBeLessThanOrEqual(160);
    expect(animStats.svgTransitions).toBe(0);
    expect(animStats.clientListTransitions).toBe(0);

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

    errors.assertClean();
  });

  test("BaseSwitch symmetric thumb containment at 14px root across all usages, light/dark themes and desktop/mobile", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await setThemeCookie(page, "light", BASE_URL);
    await loginAsAdmin(page);

    const clients = buildDeterministicClients(FIXED_VISUAL_TIME.toISOString());
    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/client") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(clients),
        });
        return;
      }
      if (url.pathname === "/api/client/101" && route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ...clients[0],
            allowedIps: ["0.0.0.0/0", "::/0"],
            serverAllowedIps: ["10.8.0.2/32"],
            firewallIps: null,
            dns: ["1.1.1.1"],
            mtu: 1420,
            preUp: "",
            postUp: "",
            preDown: "",
            postDown: "",
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.route("**/api/obfuscator-presets", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { id: 1, name: "default", isDefault: true, mode: "WIREGUARD" },
          { id: 2, name: "socks5-media", isDefault: false, mode: "SOCKS5" },
        ]),
      });
    });

    await page.route("**/api/admin/general", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            sessionTimeout: 3600,
            metricsPasswordSet: false,
            metricsPrometheus: false,
            metricsJson: true,
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.route("**/api/admin/interface", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            mtu: 1420,
            device: "eth0",
            firewallEnabled: true,
            egressMode: "wan",
            ipv4Cidr: "10.8.0.0/24",
            ipv6Cidr: "fdcc:ad94::/64",
            serverPublicIpV4: "203.0.113.5",
            serverPublicIpV6: null,
            serverPublicDomain: null,
          }),
        });
        return;
      }
      await route.continue();
    });

    const measureSwitch = async (
      locator: ReturnType<typeof page.locator>,
      expectedState: "checked" | "unchecked",
      contextLabel: string,
    ) => {
      await expect(locator).toBeVisible();
      await expect(locator).toHaveAttribute("data-state", expectedState);
      // Allow switch transform transition (200ms) to finish before reading bounding rects
      await page.waitForTimeout(260);
      await expect
        .poll(() =>
          locator.evaluate((el) => {
            const thumb = el.querySelector("span");
            const active = [
              ...el.getAnimations(),
              ...(thumb ? thumb.getAnimations() : []),
            ].filter((a) => a.playState === "running");
            return active.length;
          }),
        )
        .toBe(0);

      const m = await locator.evaluate((el) => {
        const thumb = el.querySelector("span");
        if (!thumb) throw new Error("SwitchThumb span missing");
        const trackRect = el.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        const trackStyle = getComputedStyle(el);
        const thumbStyle = getComputedStyle(thumb);
        return {
          rootFontSize: parseFloat(
            getComputedStyle(document.documentElement).fontSize,
          ),
          trackWidth: trackRect.width,
          trackHeight: trackRect.height,
          thumbWidth: thumbRect.width,
          thumbHeight: thumbRect.height,
          leftInset: thumbRect.left - trackRect.left,
          rightInset: trackRect.right - thumbRect.right,
          topInset: thumbRect.top - trackRect.top,
          bottomInset: trackRect.bottom - thumbRect.bottom,
          trackBg: trackStyle.backgroundColor,
          thumbBg: thumbStyle.backgroundColor,
        };
      });

      expect(m.rootFontSize, `${contextLabel}: root font-size`).toBe(14);
      expect(
        Math.abs(m.trackWidth - 40),
        `${contextLabel}: track width=${m.trackWidth}px expected 40px`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(m.trackHeight - 22),
        `${contextLabel}: track height=${m.trackHeight}px expected 22px`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(m.thumbWidth - 18),
        `${contextLabel}: thumb width=${m.thumbWidth}px expected 18px`,
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(m.thumbHeight - 18),
        `${contextLabel}: thumb height=${m.thumbHeight}px expected 18px`,
      ).toBeLessThanOrEqual(0.5);

      expect(
        m.leftInset,
        `${contextLabel}: thumb overflows left edge (leftInset=${m.leftInset})`,
      ).toBeGreaterThanOrEqual(-0.1);
      expect(
        m.rightInset,
        `${contextLabel}: thumb overflows right edge (rightInset=${m.rightInset})`,
      ).toBeGreaterThanOrEqual(-0.1);
      expect(
        m.topInset,
        `${contextLabel}: thumb overflows top edge (topInset=${m.topInset})`,
      ).toBeGreaterThanOrEqual(-0.1);
      expect(
        m.bottomInset,
        `${contextLabel}: thumb overflows bottom edge (bottomInset=${m.bottomInset})`,
      ).toBeGreaterThanOrEqual(-0.1);

      expect(
        Math.abs(m.topInset - 2),
        `${contextLabel}: topInset=${m.topInset} expected ~2px`,
      ).toBeLessThanOrEqual(0.75);
      expect(
        Math.abs(m.bottomInset - 2),
        `${contextLabel}: bottomInset=${m.bottomInset} expected ~2px`,
      ).toBeLessThanOrEqual(0.75);
      expect(
        Math.abs(m.topInset - m.bottomInset),
        `${contextLabel}: vertical asymmetry top=${m.topInset} bottom=${m.bottomInset}`,
      ).toBeLessThanOrEqual(0.75);

      if (expectedState === "unchecked") {
        expect(
          Math.abs(m.leftInset - 2),
          `${contextLabel}: unchecked leftInset=${m.leftInset} expected ~2px`,
        ).toBeLessThanOrEqual(0.75);
        expect(
          Math.abs(m.rightInset - 20),
          `${contextLabel}: unchecked rightInset=${m.rightInset} expected ~20px`,
        ).toBeLessThanOrEqual(0.75);
      } else {
        expect(
          Math.abs(m.rightInset - 2),
          `${contextLabel}: checked rightInset=${m.rightInset} expected ~2px`,
        ).toBeLessThanOrEqual(0.75);
        expect(
          Math.abs(m.leftInset - 20),
          `${contextLabel}: checked leftInset=${m.leftInset} expected ~20px`,
        ).toBeLessThanOrEqual(0.75);
      }

      expect(
        m.trackBg,
        `${contextLabel}: thumb and track background must differ`,
      ).not.toBe(m.thumbBg);

      return m;
    };

    const viewports = [
      { name: "desktop-1280", width: 1280, height: 800 },
      { name: "mobile-375", width: 375, height: 812 },
      { name: "mobile-320", width: 320, height: 700 },
    ] as const;

    for (const theme of ["light", "dark"] as const) {
      await setThemeCookie(page, theme, BASE_URL);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoHydrated(page, `${BASE_URL}/`);
      if (theme === "dark") {
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      } else {
        await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      }

      // 1. Clients dashboard (ClientCardSwitch) across desktop & mobile viewports
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const switches = page.locator('main button[role="switch"]');
        await expect(switches).toHaveCount(3);
        const checkedM = await measureSwitch(
          switches.nth(0),
          "checked",
          `${theme}/${vp.name}/client-card-enabled`,
        );
        const uncheckedM = await measureSwitch(
          switches.nth(1),
          "unchecked",
          `${theme}/${vp.name}/client-card-disabled`,
        );
        expect(
          Math.abs(uncheckedM.leftInset - checkedM.rightInset),
          `${theme}/${vp.name}/client-card horizontal symmetry`,
        ).toBeLessThanOrEqual(0.75);
        await assertNoHorizontalOverflow(page);
      }

      // 2. Client edit page (/clients/101, FormSwitchField #enabled) via SPA navigation
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator('a[href="/clients/101"]').first().click();
      await expect(page).toHaveURL(/\/clients\/101$/);
      const clientEnabledSwitch = page.locator('button[role="switch"]#enabled');
      const clientChecked = await measureSwitch(
        clientEnabledSwitch,
        "checked",
        `${theme}/client-edit-initial`,
      );
      await clientEnabledSwitch.click();
      const clientUnchecked = await measureSwitch(
        clientEnabledSwitch,
        "unchecked",
        `${theme}/client-edit-toggled`,
      );
      expect(
        Math.abs(clientUnchecked.leftInset - clientChecked.rightInset),
        `${theme}/client-edit horizontal symmetry`,
      ).toBeLessThanOrEqual(0.75);
      await page.setViewportSize({ width: 320, height: 700 });
      await assertNoHorizontalOverflow(page);

      // 3. Admin General (/admin/general, FormSwitchField #prometheus & #json)
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator('nav a[href="/admin"]').click();
      await expect(page).toHaveURL(/\/admin/);
      await page.locator('a[href="/admin/general"]').first().click();
      await expect(page).toHaveURL(/\/admin\/general$/);

      const prometheusSwitch = page.locator('button[role="switch"]#prometheus');
      const jsonSwitch = page.locator('button[role="switch"]#json');
      const promUnchecked = await measureSwitch(
        prometheusSwitch,
        "unchecked",
        `${theme}/admin-general-prometheus-initial`,
      );
      await measureSwitch(
        jsonSwitch,
        "checked",
        `${theme}/admin-general-json-initial`,
      );
      await prometheusSwitch.click();
      const promChecked = await measureSwitch(
        prometheusSwitch,
        "checked",
        `${theme}/admin-general-prometheus-toggled`,
      );
      expect(
        Math.abs(promUnchecked.leftInset - promChecked.rightInset),
        `${theme}/admin-general horizontal symmetry`,
      ).toBeLessThanOrEqual(0.75);
      await page.setViewportSize({ width: 375, height: 812 });
      await assertNoHorizontalOverflow(page);

      // 4. Admin Interface (/admin/interface, FormSwitchField #firewallEnabled & #egressWarp)
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator('a[href="/admin/interface"]').first().click();
      await expect(page).toHaveURL(/\/admin\/interface$/);

      const firewallSwitch = page.locator(
        'button[role="switch"]#firewallEnabled',
      );
      const warpSwitch = page.locator('button[role="switch"]#egressWarp');
      const fwChecked = await measureSwitch(
        firewallSwitch,
        "checked",
        `${theme}/admin-interface-firewall-initial`,
      );
      const warpUnchecked = await measureSwitch(
        warpSwitch,
        "unchecked",
        `${theme}/admin-interface-warp-initial`,
      );
      expect(
        Math.abs(warpUnchecked.leftInset - fwChecked.rightInset),
        `${theme}/admin-interface horizontal symmetry`,
      ).toBeLessThanOrEqual(0.75);

      await warpSwitch.click();
      await measureSwitch(
        warpSwitch,
        "checked",
        `${theme}/admin-interface-warp-toggled`,
      );
      await page.setViewportSize({ width: 320, height: 700 });
      await assertNoHorizontalOverflow(page);
    }

    await setThemeCookie(page, "light", BASE_URL);
    errors.assertClean();
  });
});
