import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  assertNoHorizontalOverflow,
  attachErrorGate,
  escapeRegex,
  loginAsAdmin,
  setLocaleCookie,
} from "./helpers";

const BASE_ROOT_RE = new RegExp(`^${escapeRegex(BASE_URL)}/?$`);

test.describe("Cross-browser live smoke (Chromium, Firefox, WebKit)", () => {
  test("login, create/search/toggle/delete client, keyboard menu, text zoom and logout", async ({
    page,
  }, testInfo) => {
    const errors = attachErrorGate(page);
    await setLocaleCookie(page, "en", BASE_URL);
    await loginAsAdmin(page);

    const clientName = `e2e-smoke-${testInfo.project.name}`;

    // Create a client via modal form
    await page.getByRole("button", { name: /^new$/i }).click();
    let dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#name").fill(clientName);
    await dialog.getByRole("button", { name: /create/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(clientName, { exact: true })).toBeVisible();

    // Filter persists visibly across route navigation (D3)
    const searchInput = page.locator('input[placeholder*="Search" i]');
    await searchInput.fill(clientName);
    await expect(page.getByText(clientName, { exact: true })).toBeVisible();

    await page.locator('nav a[href="/me"]').click();
    await expect(page).toHaveURL(/\/me$/);
    await page.locator('nav a[href="/"]').click();
    await expect(page).toHaveURL(BASE_ROOT_RE);
    await expect(searchInput).toHaveValue(clientName);
    await page.getByRole("button", { name: /clear search/i }).click();

    // Toggle switch works
    const row = page
      .locator(".divide-y > div")
      .filter({ hasText: clientName })
      .first();
    const switchBtn = row.getByRole("switch");
    await expect(switchBtn).toHaveAttribute("aria-checked", "true");
    await switchBtn.click();
    await expect(switchBtn).toHaveAttribute("aria-checked", "false");

    // 200% text scaling check without horizontal overflow on desktop (R5)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "28px";
    });
    await assertNoHorizontalOverflow(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });

    // Keyboard interaction on Account menu trigger (D6)
    const userMenuBtn = page.getByRole("button", { name: /account menu:/i });
    await userMenuBtn.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();

    // Clean up created client
    await row.getByRole("link", { name: clientName, exact: true }).click();
    await expect(page).toHaveURL(/\/clients\/\d+$/);
    await page.locator("main form button", { hasText: /^Delete$/ }).click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /delete client/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(BASE_ROOT_RE);
    await expect(
      page.locator("main").getByText(clientName, { exact: true }),
    ).toHaveCount(0);

    // Logout works cleanly
    await page.getByRole("button", { name: /logout/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);

    errors.assertClean();
  });
});
