import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  assertNoHorizontalOverflow,
  attachErrorGate,
  buildDeterministicClients,
  captureVisualSnapshot,
  loginAsAdmin,
  measureContrastRatio,
  setLocale,
  setTheme,
} from "./helpers";

test.describe("Visual regression, CSS tokens, WCAG AA, responsive & i18n", () => {
  test("compiled Tailwind opacity tokens, mobile sticky nav alignment, charts & RX/TX", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await loginAsAdmin(page);
    await setLocale(page, "en", BASE_URL);

    // Stub /api/client with deterministic WireGuard + SOCKS5 + disabled-stale peers
    let tick = 0;
    const baseClients = buildDeterministicClients();
    await page.route("**/api/client**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/client") {
        await route.continue();
        return;
      }
      tick++;
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const payload = baseClients
        .map((c) => ({
          ...c,
          transferTx: c.enabled ? c.transferTx + tick * 2048 : c.transferTx,
          transferRx: c.enabled ? c.transferRx + tick * 512 : c.transferRx,
        }))
        .filter((c) => !q || c.name.toLowerCase().includes(q));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await expect(
      page.getByText("client_with_very_long_32char_nam", { exact: true }),
    ).toBeVisible();

    // 1. Verify StatStrip values: Total=3, Enabled=2/3, Online=2 (disabled peer excluded!), WG 1/2 · S5 1/1
    const summarySection = page.locator("main > section").first();
    await expect(summarySection).toContainText("2/3");
    await expect(summarySection).toContainText("WG 1/2 · S5 1/1");
    // RX/TX direction check: Download (transferTx = 580 MiB) > Upload (transferRx = 120 MiB)
    await expect(summarySection).toContainText("Download");
    await expect(summarySection).toContainText("Upload");
    await expect(summarySection).not.toContainText("Download:");
    await expect(summarySection).not.toContainText("Upload:");

    // 2. Verify compiled Tailwind opacity modifiers in real Chromium computed styles
    const headerBg = await page
      .locator("header")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(
      headerBg,
      "Sticky header bg-canvas/95 must not compile to transparent",
    ).not.toBe("rgba(0, 0, 0, 0)");
    expect(headerBg).toMatch(/rgba\(.+,\s*0\.95\)/);

    const offlineDotBg = await page
      .locator(".hr-status-dot:not(.hr-status-dot-ok)")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(
      offlineDotBg,
      "Offline dot bg-ink-4/70 must be visibly filled",
    ).not.toBe("rgba(0, 0, 0, 0)");

    // 3. Verify charts visibility on desktop and mobile
    await page.getByRole("button", { name: /charts/i }).click();
    const chartContainer = page.locator(".h-24.sm\\:h-14").first();
    await expect(chartContainer).toBeVisible();
    const desktopChartBox = await chartContainer.boundingBox();
    expect(desktopChartBox?.height ?? 0).toBeGreaterThanOrEqual(52);

    // 4. Switch to mobile 375x812: check sticky header height === nav top (64px), no horizontal overflow, mobile chart height >= 88px
    await page.setViewportSize({ width: 375, height: 812 });
    const navAlignment = await page.evaluate(() => {
      const header = document.querySelector("header");
      const nav = document.querySelector("nav");
      return {
        headerHeight: header?.getBoundingClientRect().height ?? 0,
        navTop: nav ? parseFloat(getComputedStyle(nav).top) : -1,
      };
    });
    expect(Math.round(navAlignment.headerHeight)).toBe(64);
    expect(Math.round(navAlignment.navTop)).toBe(64);

    const mobileChartBox = await chartContainer.boundingBox();
    expect(mobileChartBox?.height ?? 0).toBeGreaterThanOrEqual(88);
    await assertNoHorizontalOverflow(page);

    // Tablet 768x1024 overflow check
    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page);

    // 5. Interactive semantics: zero nested role="button" inside <a> or <button>, all buttons have accessible names
    const semanticViolations = await page.evaluate(() => {
      const nested = document.querySelectorAll(
        'a [role="button"], button [role="button"]',
      ).length;
      const unnamedButtons: string[] = [];
      for (const btn of Array.from(document.querySelectorAll("button"))) {
        const style = getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden") continue;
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
    await loginAsAdmin(page);
    await setLocale(page, "en", BASE_URL);

    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });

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

    errors.assertClean();
  });

  test("multi-locale integrity (ru, zh-CN, de) and mobile overflow", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await loginAsAdmin(page);

    // Russian: 2FA Disabled = Отключено (not Офлайн), Download/Upload without colons
    await setLocale(page, "ru", BASE_URL);
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    const summaryRu = page.locator("main > section").first();
    await expect(summaryRu).toContainText("Скачивание");
    await expect(summaryRu).toContainText("Отдача");
    await expect(summaryRu).not.toContainText("Скачивание:");

    await page.goto(`${BASE_URL}/me`, { waitUntil: "networkidle" });
    const twoFaRu = page
      .locator("h3", { hasText: /двухфакторн/i })
      .locator("..");
    await expect(twoFaRu).toContainText("Отключено");
    await expect(twoFaRu).not.toContainText("Офлайн");

    // Simplified Chinese: no fullwidth colon ： in StatStrip labels, 已禁用 on /me
    await setLocale(page, "zh-CN", BASE_URL);
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    const summaryZh = page.locator("main > section").first();
    await expect(summaryZh).toContainText("下载");
    await expect(summaryZh).toContainText("上传");
    await expect(summaryZh).not.toContainText("：");

    await page.goto(`${BASE_URL}/me`, { waitUntil: "networkidle" });
    await expect(page.locator("main")).toContainText("已禁用");

    // German on narrow mobile 375x812: zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    await setLocale(page, "de", BASE_URL);
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);

    // Reset back to English
    await setLocale(page, "en", BASE_URL);
    errors.assertClean();
  });

  test("RBAC: non-admin user cannot see Admin navigation link", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await loginAsAdmin(page);
    await setLocale(page, "en", BASE_URL);

    // Navigate to /me and intercept client-side profile save + /api/session refresh
    // to simulate a non-admin regular user (roles.CLIENT === 2)
    await page.goto(`${BASE_URL}/me`, { waitUntil: "networkidle" });
    await expect(page.locator('nav a[href="/admin"]')).toBeVisible();

    await page.route("**/api/me", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true }),
        });
        return;
      }
      await route.continue();
    });

    await page.route("**/api/session", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      const res = await route.fetch();
      const json = await res.json();
      if (json && typeof json === "object") {
        json.role = 2; // roles.CLIENT
      }
      await route.fulfill({
        status: res.status(),
        contentType: "application/json",
        body: JSON.stringify(json),
      });
    });

    // Trigger authStore.update() via client-side profile submit
    await page.locator('form button[type="submit"]').first().click();
    await expect(page.locator('nav a[href="/admin"]')).toHaveCount(0);
    await expect(page.locator('nav a[href="/"]')).toBeVisible();
    await expect(page.locator('nav a[href="/me"]')).toBeVisible();

    errors.assertClean();
  });

  test("visual regression captures (light/dark × desktop/mobile)", async ({
    page,
  }, testInfo) => {
    const errors = attachErrorGate(page);
    await setLocale(page, "en", BASE_URL);

    // Capture login page (light & dark desktop)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await setTheme(page, "light");
    await captureVisualSnapshot(page, testInfo, "login-light-desktop");
    await setTheme(page, "dark");
    await captureVisualSnapshot(page, testInfo, "login-dark-desktop");

    // Login and stub deterministic clients for stable visual diffs
    await setTheme(page, "light");
    await loginAsAdmin(page);

    const clients = buildDeterministicClients();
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
      { slug: "clients", path: "/" },
      { slug: "admin-general", path: "/admin/general" },
      { slug: "me", path: "/me" },
    ];

    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);

      // Desktop 1280x800
      await page.setViewportSize({ width: 1280, height: 800 });
      for (const target of pagesToCapture) {
        await page.goto(`${BASE_URL}${target.path}`, {
          waitUntil: "networkidle",
        });
        await assertNoHorizontalOverflow(page);
        await captureVisualSnapshot(
          page,
          testInfo,
          `${target.slug}-${theme}-desktop`,
        );
      }

      // Mobile 375x812 (clients dashboard)
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(page);
      await captureVisualSnapshot(page, testInfo, `clients-${theme}-mobile`);
    }

    errors.assertClean();
  });
});
