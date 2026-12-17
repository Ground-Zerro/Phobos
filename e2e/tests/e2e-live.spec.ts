import { expect, test } from "@playwright/test";
import {
  ADMIN_PASSWORD,
  ADMIN_USERNAME,
  BASE_URL,
  CLIENT_PASSWORD,
  CLIENT_USERNAME,
  assertNoHorizontalOverflow,
  attachErrorGate,
  cleanupE2EResources,
  escapeRegex,
  generateTotpCode,
  gotoHydrated,
  loginAs,
  loginAsAdmin,
  setLocaleCookie,
  waitForHydration,
} from "./helpers";

const BASE_ROOT_RE = new RegExp(`^${escapeRegex(BASE_URL)}/?$`);

test.describe.serial("Live production E2E flows", () => {
  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    await loginAsAdmin(page);
    await cleanupE2EResources(page);
    await context.close();
  });

  test.afterAll(async ({ browser }) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    try {
      await loginAsAdmin(page);
      await cleanupE2EResources(page);
    } finally {
      await context.close();
    }
  });

  test("auth, password toggle a11y, invalid login, and upstream footer links", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);

    // Unauthenticated root redirects to /login
    await gotoHydrated(page, `${BASE_URL}/`);
    await expect(page).toHaveURL(/\/login$/);

    const usernameInput = page.locator("#login-username");
    const passwordInput = page.locator("#login-password");
    const submitBtn = page.locator('button[type="submit"]');
    const toggleBtn = page.getByRole("button", { name: /show password/i });
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toHaveAttribute("aria-pressed", "false");
    await expect(passwordInput).toHaveAttribute("type", "password");

    await toggleBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "text");
    const hideBtn = page.getByRole("button", { name: /hide password/i });
    await expect(hideBtn).toHaveAttribute("aria-pressed", "true");
    await hideBtn.click();
    await expect(passwordInput).toHaveAttribute("type", "password");

    // Invalid login returns 401, clears password, and stays on /login
    await errors.allowErrors(
      [/status of 401/i, /Failed to load resource/i],
      async () => {
        await usernameInput.fill(ADMIN_USERNAME);
        await passwordInput.fill("wrong-password-123");
        await expect(submitBtn).toBeEnabled();
        const invalidResp = page.waitForResponse(
          (res) =>
            res.url().includes("/api/session") &&
            res.request().method() === "POST" &&
            res.status() === 401,
        );
        await submitBtn.click();
        await invalidResp;
        await expect(page).toHaveURL(/\/login$/);
        await expect(passwordInput).toHaveValue("");
      },
    );

    // Valid login succeeds
    await usernameInput.fill(ADMIN_USERNAME);
    await passwordInput.fill(ADMIN_PASSWORD);
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();
    await expect(page).toHaveURL(BASE_ROOT_RE);

    // All 9 upstream footer links & attribution are present
    const expectedFooterHrefs = [
      "https://github.com/Ground-Zerro/Phobos",
      "https://boosty.to/ground_zerro",
      "https://github.com/wg-easy/wg-easy",
      "https://emile.nl/?ref=wg-easy",
      "https://opensource.org/license/agpl-v3",
      "https://github.com/wg-easy/wg-easy#donate",
      "https://github.com/ClusterM/wg-obfuscator",
      "https://github.com/ClusterM/wg-obfuscator-android",
      "https://boosty.to/cluster",
    ];
    for (const href of expectedFooterHrefs) {
      await expect(
        page.locator(`footer a[href="${href}"]`).first(),
        `Missing upstream footer link: ${href}`,
      ).toBeVisible();
    }

    await assertNoHorizontalOverflow(page);
    errors.assertClean();
  });

  test("clients CRUD (WireGuard + SOCKS5), StatStrip search isolation, height stability, R1 loopback guard, QR/config dialogs, edit and delete", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    // Create isolated SOCKS5 obfuscator preset
    const socks5PresetName = "e2e-socks5-preset";
    await gotoHydrated(page, `${BASE_URL}/admin/obfuscator-presets`);
    await page.getByRole("button", { name: /add preset/i }).click();
    let dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator('input[type="text"]').fill(socks5PresetName);
    await dialog.locator("select").selectOption("SOCKS5");
    await dialog.getByRole("button", { name: /create/i }).click();
    await expect(
      page.getByRole("heading", { name: socks5PresetName }),
    ).toBeVisible();

    // Navigate back to clients dashboard
    await gotoHydrated(page, `${BASE_URL}/`);

    // Create WireGuard client
    const wgName = "e2e-wg-client";
    await page.getByRole("button", { name: /^new$/i }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // Validation: invalid characters rejected before submit
    await dialog.locator("#name").fill("bad name!");
    await expect(
      dialog.getByRole("button", { name: /create/i }),
    ).toBeDisabled();

    // Valid name submits cleanly
    await dialog.locator("#name").fill(wgName);
    await expect(dialog.getByRole("button", { name: /create/i })).toBeEnabled();
    await dialog.getByRole("button", { name: /create/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(wgName, { exact: true })).toBeVisible();

    // Create SOCKS5 client
    const s5Name = "e2e-s5-client";
    await page.getByRole("button", { name: /^new$/i }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#name").fill(s5Name);
    const presetSelect = dialog.locator("#presetId");
    const s5OptionValue = await presetSelect
      .locator("option", { hasText: socks5PresetName })
      .getAttribute("value");
    expect(s5OptionValue).toBeTruthy();
    await presetSelect.selectOption(s5OptionValue!);
    await dialog.getByRole("button", { name: /create/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(s5Name, { exact: true })).toBeVisible();

    // R1 verification: server rejects loopback serverPublicIpV4 / localhost domain, and config avoids 127.0.0.1 target
    const ifaceGetRes = await page.request.get(`${BASE_URL}/api/admin/interface`);
    expect(ifaceGetRes.status()).toBe(200);
    const ifaceData = (await ifaceGetRes.json()) as Record<string, unknown>;
    const loopbackIpRes = await page.request.post(
      `${BASE_URL}/api/admin/interface`,
      {
        data: { ...ifaceData, serverPublicIpV4: "127.0.0.1" },
      },
    );
    expect(loopbackIpRes.status()).toBe(400);
    const localhostDomainRes = await page.request.post(
      `${BASE_URL}/api/admin/interface`,
      {
        data: { ...ifaceData, serverPublicDomain: "localhost" },
      },
    );
    expect(localhostDomainRes.status()).toBe(400);

    // Backend ?filter= API endpoint remains functional for direct callers
    const apiFilteredRes = await page.request.get(
      `${BASE_URL}/api/client?filter=${encodeURIComponent(wgName)}`,
    );
    expect(apiFilteredRes.status()).toBe(200);
    const apiFiltered = (await apiFilteredRes.json()) as Array<{
      id: number;
      name: string;
    }>;
    expect(apiFiltered.map((c) => c.name)).toContain(wgName);
    expect(apiFiltered.map((c) => c.name)).not.toContain(s5Name);

    const wgConfigRes = await page.request.get(
      `${BASE_URL}/api/client/${apiFiltered[0]!.id}/config`,
    );
    expect(wgConfigRes.status()).toBe(200);
    const wgConfigText = await wgConfigRes.text();
    expect(wgConfigText).toContain("[Interface]");
    expect(wgConfigText).not.toMatch(/^target\s*=\s*127\./m);

    // StatStrip shows total >= 2 and WG/S5 breakdown
    const summarySection = page.locator("main > section").first();
    await expect(summarySection).toContainText(/WG \d+\/\d+ · S5 \d+\/\d+/);
    const totalBeforeSearch = (
      await summarySection.locator(".font-mono.text-2xl").first().innerText()
    ).trim();
    const boxBeforeSearch = await summarySection.boundingBox();
    expect(Number(totalBeforeSearch)).toBeGreaterThanOrEqual(2);

    // Track real layout shifts during search & verify single-request budget (R3, R4)
    await page.evaluate(() => {
      (window as unknown as { __e2eCls?: number }).__e2eCls = 0;
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            value?: number;
            hadRecentInput?: boolean;
          };
          if (!shift.hadRecentInput && typeof shift.value === "number") {
            (window as unknown as { __e2eCls: number }).__e2eCls += shift.value;
          }
        }
      });
      try {
        observer.observe({ type: "layout-shift", buffered: false });
      } catch {
        // layout-shift unsupported in some engines
      }
    });

    const filterRequestsDuringSearch: string[] = [];
    const onReq = (req: { url: () => string }) => {
      const u = new URL(req.url());
      if (u.pathname === "/api/client" && u.searchParams.has("filter")) {
        filterRequestsDuringSearch.push(req.url());
      }
    };
    page.on("request", onReq);

    const searchInput = page.locator('input[placeholder*="Search" i]');
    await searchInput.fill(wgName);

    await expect(page.getByText(s5Name, { exact: true })).toBeHidden();
    await expect(page.getByText(wgName, { exact: true })).toBeVisible();
    await expect(
      page.locator("h2 .hr-pill", { hasText: `1 / ${totalBeforeSearch}` }),
    ).toBeVisible();
    page.off("request", onReq);
    expect(filterRequestsDuringSearch).toEqual([]);

    // Summary total & height stability during search
    const totalDuringSearch = (
      await summarySection.locator(".font-mono.text-2xl").first().innerText()
    ).trim();
    expect(totalDuringSearch).toBe(totalBeforeSearch);
    const boxDuringSearch = await summarySection.boundingBox();
    expect(
      Math.abs((boxDuringSearch?.height ?? 0) - (boxBeforeSearch?.height ?? 0)),
    ).toBeLessThanOrEqual(1);
    const measuredCls = await page.evaluate(
      () => (window as unknown as { __e2eCls?: number }).__e2eCls ?? 0,
    );
    expect(measuredCls).toBeLessThan(0.05);

    // Clear search restores full list
    await page.getByRole("button", { name: /clear search/i }).click();
    await expect(page.getByText(s5Name, { exact: true })).toBeVisible();

    // Sort button toggles without error
    await page.getByRole("button", { name: /sort/i }).click();

    // QR Code dialog opens with loaded SVG img + alt attribute and closes cleanly
    const wgRow = page
      .locator(".divide-y > div")
      .filter({ hasText: wgName })
      .first();
    await wgRow.getByRole("button", { name: /qr/i }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const qrImg = dialog.locator('img[src*="/qrcode.svg"]');
    await expect(qrImg).toBeVisible();
    await expect(qrImg).toHaveAttribute("alt", /qr/i);
    await expect
      .poll(() => qrImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    await dialog.getByRole("button", { name: /close/i }).click();
    await expect(dialog).toBeHidden();

    // Toggle switch disables client and persists across reload
    const switchBtn = wgRow.getByRole("switch");
    await expect(switchBtn).toHaveAttribute("aria-checked", "true");
    const toggleResp = page.waitForResponse(
      (res) =>
        res.url().includes("/api/client/") &&
        res.request().method() === "POST" &&
        res.status() === 200,
    );
    await switchBtn.click();
    await toggleResp;
    await expect(switchBtn).toHaveAttribute("aria-checked", "false");

    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    const wgRowAfterReload = page
      .locator(".divide-y > div")
      .filter({ hasText: wgName })
      .first();
    await expect(wgRowAfterReload.getByRole("switch")).toHaveAttribute(
      "aria-checked",
      "false",
    );

    // Open client edit page: verify Disabled badge, view config, delete client
    await wgRowAfterReload
      .getByRole("link", { name: wgName, exact: true })
      .click();
    await expect(page).toHaveURL(/\/clients\/\d+$/);
    await expect(
      page.locator("h2 .hr-pill", { hasText: /disabled/i }),
    ).toBeVisible();

    // View config dialog
    await page
      .getByRole("button", { name: /view config/i })
      .first()
      .click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("[Interface]");
    await dialog.getByRole("button", { name: /close/i }).click();
    await expect(dialog).toBeHidden();

    // Delete WG client
    await page.locator("main form button", { hasText: /^Delete$/ }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /delete client/i }).click();
    await expect(page).toHaveURL(BASE_ROOT_RE);
    await expect(page.getByText(wgName, { exact: true })).toBeHidden();

    // Clean up SOCKS5 client via UI as well
    const s5Row = page
      .locator(".divide-y > div")
      .filter({ hasText: s5Name })
      .first();
    await s5Row.getByRole("link", { name: s5Name, exact: true }).click();
    await expect(page).toHaveURL(/\/clients\/\d+$/);
    await page.locator("main form button", { hasText: /^Delete$/ }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /delete client/i }).click();
    await expect(page).toHaveURL(BASE_ROOT_RE);

    // Clean up temporary SOCKS5 preset
    await gotoHydrated(page, `${BASE_URL}/admin/obfuscator-presets`);
    page.once("dialog", (d) => d.accept());
    const presetCard = page
      .locator("section.hr-subcard")
      .filter({ hasText: socks5PresetName })
      .first();
    await expect(presetCard).toBeVisible();
    await presetCard.getByRole("button", { name: /delete/i }).click();
    await expect(
      page.getByRole("heading", { name: socks5PresetName }),
    ).toBeHidden();

    errors.assertClean();
  });

  test("admin panel tabs and CIDR dialog state reset on reopen", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    await page.goto(`${BASE_URL}/admin`, { waitUntil: "load" });
    await expect(
      page.locator('nav[aria-label="Admin sections"] a'),
    ).toHaveCount(6);

    for (const tab of [
      "general",
      "config",
      "interface",
      "warp",
      "obfuscator-presets",
      "hooks",
    ]) {
      await page.goto(`${BASE_URL}/admin/${tab}`, { waitUntil: "load" });
      await expect(page.locator("main")).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }

    // Regression test: Admin/CidrDialog must reset inputs on reopen after cancel
    await gotoHydrated(page, `${BASE_URL}/admin/interface`);
    await page.getByRole("button", { name: /change cidr/i }).click();
    let dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const ipv4Input = dialog.locator("#cidr-ipv4");
    const originalIpv4 = await ipv4Input.inputValue();
    expect(originalIpv4).toMatch(/\d+\.\d+\.\d+\.\d+\/\d+/);

    await ipv4Input.fill("10.250.250.0/24");
    await dialog.getByRole("button", { name: /cancel/i }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: /change cidr/i }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#cidr-ipv4")).toHaveValue(originalIpv4);
    await dialog.getByRole("button", { name: /cancel/i }).click();

    errors.assertClean();
  });

  test("account profile (/me) 2FA disabled status, setup UI, password toggle a11y, and logout", async ({
    page,
  }) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    await gotoHydrated(page, `${BASE_URL}/me`);
    await expect(page.locator("main")).toContainText(`@${ADMIN_USERNAME}`);

    // 2FA badge must say "Disabled", never "Offline"
    const twoFaHeader = page
      .locator("h3", { hasText: /two[- ]factor/i })
      .locator("..");
    await expect(twoFaHeader).toContainText(/disabled/i);
    await expect(twoFaHeader).not.toContainText(/offline/i);

    // Password fields all have accessible show/hide toggles
    const pwToggles = page.getByRole("button", { name: /show password/i });
    expect(await pwToggles.count()).toBeGreaterThanOrEqual(3);

    // Clicking "Enable Two Factor Authentication" renders QR code and TOTP key cleanly
    await page.getByRole("button", { name: /enable two[- ]factor/i }).click();
    await expect(page.locator('img[alt="2FA QR Code"]')).toBeVisible();
    await expect(page.locator('[id="2fakey"]')).toBeVisible();

    // Logout clears session and redirects to /login
    await page
      .getByRole("button", { name: /logout/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/login$/);

    errors.assertClean();
  });

  test("real server-side RBAC, ownership mutations, TOTP round-trip, and same-tab account switch isolation (R2 & R5)", async ({
    browser,
  }) => {
    test.skip(
      !CLIENT_USERNAME,
      "E2E_CLIENT_USERNAME is not set — skipping live server-side RBAC & same-tab isolation test",
    );

    // 1. Seed an admin-owned client (idempotent across retries)
    const adminCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    const adminPage = await adminCtx.newPage();
    let adminClientId = 0;
    try {
      await loginAsAdmin(adminPage);
      let all = (await (
        await adminPage.request.get(`${BASE_URL}/api/client`)
      ).json()) as Array<{ id: number; name: string }>;
      adminClientId =
        all.find((c) => c.name === "e2e-admin-private")?.id ?? 0;
      if (!adminClientId) {
        const created = await adminPage.request.post(`${BASE_URL}/api/client`, {
          data: { name: "e2e-admin-private", expiresAt: null, presetId: null },
        });
        expect(created.ok()).toBeTruthy();
        all = (await (
          await adminPage.request.get(`${BASE_URL}/api/client`)
        ).json()) as Array<{ id: number; name: string }>;
        adminClientId =
          all.find((c) => c.name === "e2e-admin-private")?.id ?? 0;
      }
      expect(adminClientId).toBeGreaterThan(0);
    } finally {
      await adminCtx.close();
    }

    // 2. Single-tab account switch isolation (R2): Admin -> Logout -> Viewer (delayed + failed first /api/client)
    const sharedCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await sharedCtx.newPage();
    const errors = attachErrorGate(page);
    try {
      await setLocaleCookie(page, "en", BASE_URL);
      await loginAsAdmin(page);
      await expect(
        page.getByText("e2e-admin-private", { exact: true }),
      ).toBeVisible();

      // Logout via SPA in the same tab
      await page.getByRole("button", { name: /logout/i }).first().click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.locator("#login-username")).toBeVisible();

      // Delay viewer's /api/client requests to verify admin data never flashes during loading
      let holdClientFetches = true;
      let releaseFirstClientFetch!: () => void;
      const firstFetchGate = new Promise<void>((resolve) => {
        releaseFirstClientFetch = resolve;
      });
      let interceptedCount = 0;

      const delayedClientHandler = async (
        route: Parameters<Parameters<typeof page.route>[1]>[0],
      ) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/api/client" && holdClientFetches) {
          interceptedCount++;
          await firstFetchGate;
        }
        try {
          await route.continue();
        } catch {
          // ignore if request was aborted before release
        }
      };
      await page.route("**/api/client**", delayedClientHandler);

      await page.locator("#login-username").fill(CLIENT_USERNAME);
      await page.locator("#login-password").fill(CLIENT_PASSWORD);
      const viewerLoginBtn = page.locator('button[type="submit"]');
      await expect(viewerLoginBtn).toBeEnabled();
      await viewerLoginBtn.click();
      await expect(page).toHaveURL(BASE_ROOT_RE, { timeout: 25_000 });

      // While viewer's first /api/client is still in flight, admin's client MUST NOT appear
      await expect
        .poll(() => interceptedCount, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(1);
      await expect(page.getByText("e2e-admin-private")).toHaveCount(0);
      await expect(page.getByText("Loading...")).toBeVisible();

      holdClientFetches = false;
      releaseFirstClientFetch();
      await expect(page.getByText(/there are no clients yet/i)).toBeVisible({
        timeout: 15_000,
      });
      await page.unroute("**/api/client**", delayedClientHandler);

      // After viewer's fetch finishes, admin's client still must not appear
      await expect(page.locator('nav a[href="/admin"]')).toHaveCount(0);
      await expect(page.locator('nav a[href="/"]')).toBeVisible();
      await expect(page.locator('nav a[href="/me"]')).toBeVisible();
      await expect(page.getByText("e2e-admin-private")).toHaveCount(0);

      // 3. Server-side RBAC + ownership mutation checks (R5)
      expect(
        (await page.request.get(`${BASE_URL}/api/admin/general`)).status(),
      ).toBe(403);
      expect(
        (await page.request.get(`${BASE_URL}/api/admin/interface`)).status(),
      ).toBe(403);
      expect(
        (
          await page.request.post(
            `${BASE_URL}/api/client/${adminClientId}/disable`,
          )
        ).status(),
      ).toBe(403);
      expect(
        (
          await page.request.delete(`${BASE_URL}/api/client/${adminClientId}`)
        ).status(),
      ).toBe(403);
      expect(
        (
          await page.request.get(
            `${BASE_URL}/api/client/${adminClientId}/config`,
          )
        ).status(),
      ).toBe(403);
      expect(
        (
          await page.request.post(
            `${BASE_URL}/api/client/${adminClientId}/generateInstallLink`,
          )
        ).status(),
      ).toBe(403);

      // Server /api/client must not leak admin's clients
      const clientListRes = await page.request.get(`${BASE_URL}/api/client`);
      expect(clientListRes.status()).toBe(200);
      const clientList = (await clientListRes.json()) as Array<{ name: string }>;
      expect(clientList.map((c) => c.name)).not.toContain("e2e-admin-private");

      // 4. Full TOTP 2FA round-trip on viewer account (enable -> login with TOTP -> disable, R5)
      await page.locator('nav a[href="/me"]').click();
      await expect(page).toHaveURL(/\/me$/);
      await page.getByRole("button", { name: /enable two[- ]factor/i }).click();
      const totpKeyEl = page.locator('[id="2fakey"]');
      await expect(totpKeyEl).toBeVisible();
      const totpSecret = (await totpKeyEl.innerText()).trim();
      expect(totpSecret.length).toBeGreaterThanOrEqual(16);

      await page.locator('[id="2facode"]').fill(generateTotpCode(totpSecret));
      await page.getByRole("button", { name: /enable two[- ]factor/i }).click();
      await expect(page.locator('[id="2fapassword"]')).toBeVisible({
        timeout: 15_000,
      });

      // Logout and sign back in with TOTP required
      await page.getByRole("button", { name: /logout/i }).first().click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.locator("#login-username")).toBeVisible();

      await page.locator("#login-username").fill(CLIENT_USERNAME);
      await page.locator("#login-password").fill(CLIENT_PASSWORD);
      await expect(page.locator('button[type="submit"]')).toBeEnabled();
      await page.locator('button[type="submit"]').click();
      await expect(page.locator("#login-totp")).toBeVisible({ timeout: 10_000 });

      await page.locator("#login-password").fill(CLIENT_PASSWORD);
      await page.locator("#login-totp").fill(generateTotpCode(totpSecret));
      await expect(page.locator('button[type="submit"]')).toBeEnabled();
      await page.locator('button[type="submit"]').click();
      await expect(page).toHaveURL(BASE_ROOT_RE, { timeout: 25_000 });

      // Cleanly disable 2FA on viewer account
      await page.locator('nav a[href="/me"]').click();
      await expect(page).toHaveURL(/\/me$/);
      await page.locator('[id="2fapassword"]').fill(CLIENT_PASSWORD);
      await page.getByRole("button", { name: /disable two[- ]factor/i }).click();
      await expect(
        page.getByRole("button", { name: /enable two[- ]factor/i }),
      ).toBeVisible({ timeout: 15_000 });

      // 5. Same-tab failure check: Logout -> fail first /api/client on re-login -> error UI, zero stale leak (R2 + D4)
      await page.getByRole("button", { name: /logout/i }).first().click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.locator("#login-username")).toBeVisible();
      await errors.allowErrors(
        [/status of 500/i, /Failed to load resource/i],
        async () => {
          const failClientHandler = async (
            route: Parameters<Parameters<typeof page.route>[1]>[0],
          ) => {
            const url = new URL(route.request().url());
            if (url.pathname === "/api/client") {
              await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({ message: "Simulated login fetch error" }),
              });
              return;
            }
            await route.continue();
          };
          await page.route("**/api/client**", failClientHandler);
          await page.locator("#login-username").fill(CLIENT_USERNAME);
          await page.locator("#login-password").fill(CLIENT_PASSWORD);
          await expect(page.locator('button[type="submit"]')).toBeEnabled();
          await page.locator('button[type="submit"]').click();
          await expect(page).toHaveURL(BASE_ROOT_RE, { timeout: 25_000 });
          await expect(page.locator('[role="alert"]')).toBeVisible();
          await expect(page.getByText("e2e-admin-private")).toHaveCount(0);
          await page.unroute("**/api/client**", failClientHandler);
        },
        { allow5xxUrl: /\/api\/client$/ },
      );

      errors.assertClean();

      // 6. Direct navigation to /admin is blocked by upstream auth middleware
      const adminNavResp = await page.goto(`${BASE_URL}/admin/general`, {
        waitUntil: "domcontentloaded",
      });
      expect(adminNavResp?.status() ?? 0).toBeGreaterThanOrEqual(400);
      await expect(
        page.locator('nav[aria-label="Admin sections"]'),
      ).toHaveCount(0);
    } finally {
      await sharedCtx.close();
    }
  });
});
