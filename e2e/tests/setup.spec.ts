import { expect, test } from "@playwright/test";
import {
  ADMIN_PASSWORD,
  ADMIN_USERNAME,
  SETUP_BASE_URL,
  assertNoHorizontalOverflow,
  attachErrorGate,
} from "./helpers";

test.describe("Setup wizard E2E", () => {
  test.skip(
    !SETUP_BASE_URL,
    "E2E_SETUP_BASE_URL is not set — skipping fresh setup wizard test",
  );

  test("completes /setup/1 -> /setup/4 and signs in", async ({ page }) => {
    const errors = attachErrorGate(page);

    // Fresh uninitialized instance redirects / to /setup/1
    await page.goto(`${SETUP_BASE_URL}/`, { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/setup\/1$/);
    await assertNoHorizontalOverflow(page);

    // Step 1 -> Step 2
    await page.getByRole("link", { name: /continue/i }).click();
    await expect(page).toHaveURL(/\/setup\/2$/);

    // Password toggle buttons have accessible names
    const pwToggle = page
      .getByRole("button", { name: /show password/i })
      .first();
    await expect(pwToggle).toBeVisible();
    await expect(page.locator("#password")).toHaveAttribute("type", "password");
    await pwToggle.click();
    await expect(page.locator("#password")).toHaveAttribute("type", "text");

    await page.locator("#username").fill(ADMIN_USERNAME);
    await page.locator("#password").fill(ADMIN_PASSWORD);
    await page.locator("#confirmPassword").fill(ADMIN_PASSWORD);
    await page.locator('button[type="submit"]').click();

    // Step 3: host config
    await expect(page).toHaveURL(/\/setup\/3$/);
    await page.locator("#host").fill("127.0.0.1");
    await page.locator('button[type="submit"]').click();

    // Step 4: TLS selection — verify all 4 modes render and skip for HTTP E2E container
    await expect(page).toHaveURL(/\/setup\/4$/);
    const tlsModeButtons = page.locator('main button[type="button"]');
    expect(await tlsModeButtons.count()).toBeGreaterThanOrEqual(4);

    // Select the "skip" option (last mode card)
    await tlsModeButtons.nth(3).click();
    await page.getByRole("button", { name: /continue/i }).click();

    // Redirects to /login and accepts the newly created admin account
    await expect(page).toHaveURL(/\/login$/);
    await page.locator("#login-username").fill(ADMIN_USERNAME);
    await page.locator("#login-password").fill(ADMIN_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(`${SETUP_BASE_URL}/?$`));
    await expect(page.locator("main")).toBeVisible();

    errors.assertClean();
  });
});
