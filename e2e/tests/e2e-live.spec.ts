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

  test("clients CRUD (WireGuard + SOCKS5), StatStrip search isolation, QR/config dialogs, edit and delete", async ({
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

    // StatStrip shows total >= 2 and WG/S5 breakdown
    const summarySection = page.locator("main > section").first();
    await expect(summarySection).toContainText(/WG \d+\/\d+ · S5 \d+\/\d+/);
    const totalBeforeSearch = (
      await summarySection.locator(".font-mono.text-2xl").first().innerText()
    ).trim();
    const boxBeforeSearch = await summarySection.boundingBox();
    expect(Number(totalBeforeSearch)).toBeGreaterThanOrEqual(2);

    // Search uses ?filter= and isolates StatStrip total & height (zero CLS)
    const searchInput = page.locator('input[placeholder*="Search" i]');
    const filterRespPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/client") &&
        new URL(res.url()).searchParams.get("filter") === wgName &&
        res.status() === 200,
    );
    await searchInput.fill(wgName);
    await filterRespPromise;

    await expect(page.getByText(s5Name, { exact: true })).toBeHidden();
    await expect(page.getByText(wgName, { exact: true })).toBeVisible();
    await expect(
      page.locator("h2 .hr-pill", { hasText: `1 / ${totalBeforeSearch}` }),
    ).toBeVisible();

    const totalDuringSearch = (
      await summarySection.locator(".font-mono.text-2xl").first().innerText()
    ).trim();
    expect(totalDuringSearch).toBe(totalBeforeSearch);
    const boxDuringSearch = await summarySection.boundingBox();
    expect(
      Math.abs((boxDuringSearch?.height ?? 0) - (boxBeforeSearch?.height ?? 0)),
    ).toBeLessThanOrEqual(1);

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

    // Open client edit page: verify Disabled badge (not Enabled!), view config, delete client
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

  test("real server-side RBAC for non-admin client user", async ({
    browser,
  }) => {
    test.skip(
      !CLIENT_USERNAME,
      "E2E_CLIENT_USERNAME is not set — skipping live server-side RBAC test",
    );

    const adminCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    const adminPage = await adminCtx.newPage();
    await loginAsAdmin(adminPage);
    const created = await adminPage.request.post(`${BASE_URL}/api/client`, {
      data: { name: "e2e-admin-private", expiresAt: null, presetId: null },
    });
    expect(created.ok()).toBeTruthy();
    await adminCtx.close();

    const clientCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    const clientPage = await clientCtx.newPage();
    const errors = attachErrorGate(clientPage);
    try {
      await setLocaleCookie(clientPage, "en", BASE_URL);
      await loginAs(clientPage, CLIENT_USERNAME, CLIENT_PASSWORD, BASE_URL);

      // Server API must reject admin endpoints with 403
      const adminGeneralRes = await clientPage.request.get(
        `${BASE_URL}/api/admin/general`,
      );
      expect(adminGeneralRes.status()).toBe(403);

      const adminInterfaceRes = await clientPage.request.get(
        `${BASE_URL}/api/admin/interface`,
      );
      expect(adminInterfaceRes.status()).toBe(403);

      // Server /api/client must not leak admin's clients
      const clientListRes = await clientPage.request.get(
        `${BASE_URL}/api/client`,
      );
      expect(clientListRes.status()).toBe(200);
      const clientList = (await clientListRes.json()) as Array<{
        name: string;
      }>;
      expect(clientList.map((c) => c.name)).not.toContain("e2e-admin-private");

      // UI hides Admin navigation link and does not show admin's client
      await expect(clientPage.locator('nav a[href="/admin"]')).toHaveCount(0);
      await expect(clientPage.locator('nav a[href="/"]')).toBeVisible();
      await expect(clientPage.locator('nav a[href="/me"]')).toBeVisible();
      await expect(clientPage.getByText("e2e-admin-private")).toHaveCount(0);

      errors.assertClean();

      // Direct navigation to /admin is blocked by upstream auth middleware (abortNavigation)
      const adminNavResp = await clientPage.goto(`${BASE_URL}/admin/general`, {
        waitUntil: "domcontentloaded",
      });
      expect(adminNavResp?.status() ?? 0).toBeGreaterThanOrEqual(400);
      await expect(
        clientPage.locator('nav[aria-label="Admin sections"]'),
      ).toHaveCount(0);
    } finally {
      await clientCtx.close();
    }
  });
});
