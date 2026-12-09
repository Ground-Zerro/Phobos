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
  test("compiled Tailwind opacity tokens, mobile sticky nav (14px root), RX/TX math, filter param & charts", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    let pollTick = 0;
    const filterCalls: string[] = [];
    const baseClients = buildDeterministicClients(new Date().toISOString());

    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      const filter = (url.searchParams.get("filter") || "").trim();
      if (filter) {
        filterCalls.push(filter);
      } else {
        pollTick++;
      }

      // Tick 1: baseline totals (500 MB + 80 MB = 580 MB download; 100 MB + 20 MB = 120 MB upload)
      // Tick 2+: +300 B/s download (+250 WG + 50 S5), +100 B/s upload (+75 WG + 25 S5)
      // Small per-tick increment keeps displayed MB totals exact (580 MB / 120 MB) across ticks
      const step = Math.max(0, pollTick - 1);
      const payload = baseClients
        .map((c) => {
          if (!c.enabled) return c;
          const isWg = c.preset.mode === "WIREGUARD";
          return {
            ...c,
            transferTx: c.transferTx + step * (isWg ? 250 : 50),
            transferRx: c.transferRx + step * (isWg ? 75 : 25),
          };
        })
        .filter((c) => {
          if (!filter) return true;
          const f = filter.toLowerCase();
          return (
            c.name.toLowerCase().includes(f) ||
            c.ipv4Address.toLowerCase().includes(f) ||
            c.ipv6Address.toLowerCase().includes(f)
          );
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

    // Wait for 2nd poll tick so rates become non-zero (300 B/s down, 100 B/s up)
    const summarySection = page.locator("main > section").first();
    await expect(summarySection).toContainText("300 B/s", { timeout: 10_000 });
    await expect(summarySection).toContainText("100 B/s");

    // 1. Exact numerical StatStrip assertions:
    // Total=3, Enabled=2/3, Online=2 (disabled-stale-peer excluded), WG 1/2 · S5 1/1
    // Download = 580 MB (500 + 80), Upload = 120 MB (100 + 20)
    const statCards = summarySection.locator("> div");
    await expect(statCards.nth(0)).toContainText("3");
    await expect(statCards.nth(0)).toContainText("2/3");
    await expect(statCards.nth(1)).toContainText("2");
    await expect(statCards.nth(1)).toContainText("WG 1/2 · S5 1/1");
    await expect(statCards.nth(2)).toContainText("Download");
    await expect(statCards.nth(2)).not.toContainText("Download:");
    await expect(statCards.nth(2)).toContainText("300 B/s");
    await expect(statCards.nth(2)).toContainText("580 MB");
    await expect(statCards.nth(3)).toContainText("Upload");
    await expect(statCards.nth(3)).not.toContainText("Upload:");
    await expect(statCards.nth(3)).toContainText("100 B/s");
    await expect(statCards.nth(3)).toContainText("120 MB");

    // Per-client RX/TX direction on the first card (500 MB download, 100 MB upload)
    const firstRow = page.locator(".divide-y > div").first();
    await expect(firstRow).toContainText("500 MB");
    await expect(firstRow).toContainText("100 MB");

    // 2. Search uses ?filter= without duplicate bursts and keeps StatStrip total unchanged
    filterCalls.length = 0;
    const searchInput = page.locator('input[placeholder*="Search" i]');
    await searchInput.fill("socks5");
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeHidden();
    await expect(
      page.getByText("socks5-proxy-peer", { exact: true }),
    ).toBeVisible();
    expect(filterCalls[0]).toBe("socks5");
    await expect(statCards.nth(0)).toContainText("3");
    await expect(
      page.locator("h2 .hr-pill", { hasText: "1 / 3" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /clear search/i }).click();
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeVisible();

    // 3. Compiled Tailwind opacity modifiers in real computed styles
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

    // 4. Charts visibility on desktop (sm:h-14 = 3.5rem = 49px at 14px root)
    await page.getByRole("button", { name: /charts/i }).click();
    const chartContainer = page.locator(".h-24.sm\\:h-14").first();
    await expect(chartContainer).toBeVisible();
    const desktopChartBox = await chartContainer.boundingBox();
    expect(desktopChartBox?.height ?? 0).toBeGreaterThanOrEqual(48);

    // 5. Mobile 375x812: root font-size is 14px -> h-16 === top-16 === 56px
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

    // 6. Interactive semantics: zero nested role="button", all visible buttons named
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

  test("WCAG AA contrast (>= 4.5:1) in light and dark themes", async ({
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

  test("multi-locale integrity (ru, zh-CN, de) and mobile overflow", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await loginAsAdmin(page);

    async function selectLanguage(optionName: string) {
      const trigger = page.locator('header button[role="combobox"]');
      await expect(trigger).toBeVisible();
      await trigger.click();
      await page.getByRole("option", { name: optionName, exact: true }).click();
    }

    // Russian: 2FA Disabled = Отключено (not Офлайн), Скачано/Отправлено without colons
    await selectLanguage("Русский");
    const summaryRu = page.locator("main > section").first();
    await expect(summaryRu).toContainText("Скачано");
    await expect(summaryRu).toContainText("Отправлено");
    await expect(summaryRu).not.toContainText("Скачано:");
    await expect(summaryRu).not.toContainText("Отправлено:");

    await page.locator('nav a[href="/me"]').click();
    await expect(page).toHaveURL(/\/me$/);
    const twoFaRu = page
      .locator("h3", { hasText: /двухфакторн/i })
      .locator("..");
    await expect(twoFaRu).toContainText("Отключено");
    await expect(twoFaRu).not.toContainText("Офлайн");

    // Simplified Chinese: no fullwidth colon ： in StatStrip labels, 已禁用 on /me
    await selectLanguage("简体中文");
    await expect(page.locator("main")).toContainText("已禁用");
    await page.locator('nav a[href="/"]').click();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    const summaryZh = page.locator("main > section").first();
    await expect(summaryZh).toContainText("下载");
    await expect(summaryZh).toContainText("上传");
    await expect(summaryZh).not.toContainText("：");

    // German on narrow mobile 375x812: zero horizontal overflow
    await selectLanguage("Deutsch");
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.locator("main")).toBeVisible();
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

    // Freeze /api/information latestRelease for reproducible footer snapshots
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
});
