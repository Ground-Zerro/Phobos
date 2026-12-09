import { expect, type Page, type TestInfo } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

export const BASE_URL =
  process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:51831";
export const SETUP_BASE_URL = process.env.E2E_SETUP_BASE_URL || "";
export const ADMIN_USERNAME = process.env.E2E_USERNAME || "admin";
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD || "PhobosE2E!2026";
export const CLIENT_USERNAME = process.env.E2E_CLIENT_USERNAME || "";
export const CLIENT_PASSWORD =
  process.env.E2E_CLIENT_PASSWORD || ADMIN_PASSWORD;

export const FIXED_VISUAL_TIME = new Date("2026-06-15T12:00:00.000Z");
export const E2E_PREFIX = "e2e-";

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface ErrorGate {
  pageErrors: string[];
  consoleErrors: string[];
  serverErrors: string[];
  assertClean: () => void;
  reset: () => void;
}

export function attachErrorGate(page: Page): ErrorGate {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => {
    const msg = err.message || String(err);
    // WebKit emits a benign cancellation error when navigation aborts an in-flight fetch
    if (msg.includes("due to access control checks")) return;
    pageErrors.push(msg);
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (
        text.includes("status of 401") ||
        text.includes("status of 403") ||
        text.includes("due to access control checks") ||
        text.includes(
          'FetchError: [GET] "/api/client": <no response> Load failed',
        ) ||
        text.includes(
          "Failed to load resource: the server responded with a status of 401",
        ) ||
        text.includes(
          "Failed to load resource: the server responded with a status of 403",
        )
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    serverErrors,
    reset() {
      pageErrors.length = 0;
      consoleErrors.length = 0;
      serverErrors.length = 0;
    },
    assertClean() {
      expect(
        pageErrors,
        `Uncaught page errors: ${pageErrors.join("\n")}`,
      ).toEqual([]);
      expect(
        consoleErrors,
        `Console errors: ${consoleErrors.join("\n")}`,
      ).toEqual([]);
      expect(
        serverErrors,
        `HTTP 5xx responses: ${serverErrors.join("\n")}`,
      ).toEqual([]);
    },
  };
}

export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const root = document.getElementById("__nuxt") as
        | (HTMLElement & { __vue_app__?: unknown })
        | null;
      return Boolean(root?.__vue_app__);
    },
    undefined,
    { polling: 200, timeout: 45_000 },
  );
}

export async function gotoHydrated(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitForHydration(page);
}

export async function loginAs(
  page: Page,
  username: string,
  password: string,
  baseUrl = BASE_URL,
): Promise<void> {
  await gotoHydrated(page, `${baseUrl}/login`);
  const userInput = page.locator("#login-username");
  const passInput = page.locator("#login-password");
  const submitBtn = page.locator('button[type="submit"]');
  await expect(userInput).toBeVisible();

  await userInput.fill(username);
  await passInput.fill(password);
  await expect(submitBtn).toBeEnabled();

  const loginResp = page.waitForResponse(
    (res) =>
      res.url().includes("/api/session") &&
      res.request().method() === "POST" &&
      res.status() === 200,
  );
  await submitBtn.click();
  await loginResp;
  await expect(page).toHaveURL((url) => url.pathname === "/", {
    timeout: 25_000,
  });
  await expect(page.locator("main")).toBeVisible();
}

export function loginAsAdmin(page: Page, baseUrl = BASE_URL): Promise<void> {
  return loginAs(page, ADMIN_USERNAME, ADMIN_PASSWORD, baseUrl);
}

export async function cleanupE2EResources(
  page: Page,
  baseUrl = BASE_URL,
): Promise<void> {
  const clientsRes = await page.request.get(`${baseUrl}/api/client`);
  if (clientsRes.ok()) {
    const clients = (await clientsRes.json()) as Array<{
      id: number;
      name: string;
    }>;
    for (const c of clients) {
      if (c.name.startsWith(E2E_PREFIX)) {
        await page.request.delete(`${baseUrl}/api/client/${c.id}`);
      }
    }
  }

  const presetsRes = await page.request.get(
    `${baseUrl}/api/admin/obfuscator-presets`,
  );
  if (presetsRes.ok()) {
    const presets = (await presetsRes.json()) as Array<{
      id: number;
      name: string;
      isDefault: boolean;
    }>;
    for (const p of presets) {
      if (!p.isDefault && p.name.startsWith(E2E_PREFIX)) {
        await page.request.delete(
          `${baseUrl}/api/admin/obfuscator-presets/${p.id}`,
        );
      }
    }
  }
}

export async function setLocaleCookie(
  page: Page,
  locale: "en" | "ru" | "zh-CN" | "de",
  baseUrl = BASE_URL,
): Promise<void> {
  await page.context().clearCookies({ name: "i18n_redirected" });
  await page.context().addCookies([
    {
      name: "i18n_redirected",
      value: locale,
      url: baseUrl,
    },
  ]);
}

export async function setLocale(
  page: Page,
  locale: "en" | "ru" | "zh-CN" | "de",
  baseUrl = BASE_URL,
): Promise<void> {
  await setLocaleCookie(page, locale, baseUrl);
  await page.reload({ waitUntil: "load" });
}

export async function setThemeCookie(
  page: Page,
  theme: "light" | "dark",
  baseUrl = BASE_URL,
): Promise<void> {
  await page.context().clearCookies({ name: "theme" });
  await page.context().addCookies([
    {
      name: "theme",
      value: theme,
      url: baseUrl,
    },
  ]);
}

export async function setTheme(
  page: Page,
  theme: "light" | "dark",
  baseUrl = BASE_URL,
): Promise<void> {
  await setThemeCookie(page, theme, baseUrl);
  await page.reload({ waitUntil: "load" });
  if (theme === "dark") {
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  } else {
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  }
}

export async function assertNoHorizontalOverflow(
  page: Page,
  tolerancePx = 1,
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth}, clientWidth=${metrics.clientWidth}`,
  ).toBeLessThanOrEqual(metrics.clientWidth + tolerancePx);
}

export async function measureContrastRatio(
  page: Page,
  fgSelector: string,
  bgSelector?: string,
): Promise<{
  ratio: number;
  fg: string;
  bg: string;
}> {
  return page.evaluate(
    ({ fgSel, bgSel }) => {
      const parseColor = (raw: string): [number, number, number, number] => {
        const match = raw.match(
          /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/i,
        );
        if (!match) return [0, 0, 0, 1];
        return [
          Number(match[1]),
          Number(match[2]),
          Number(match[3]),
          match[4] === undefined ? 1 : Number(match[4]),
        ];
      };

      const isVisible = (el: Element): boolean => {
        const style = getComputedStyle(el);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          parseFloat(style.opacity) === 0
        ) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const findVisible = (sel: string): Element | null => {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          if (isVisible(el)) return el;
        }
        return null;
      };

      const resolveEffectiveBg = (
        el: Element | null,
      ): [number, number, number] => {
        let cur: Element | null = el;
        const layers: Array<[number, number, number, number]> = [];
        while (cur) {
          const style = getComputedStyle(cur);
          const rgba = parseColor(style.backgroundColor);
          if (rgba[3] > 0) {
            layers.push(rgba);
            if (rgba[3] >= 0.999) break;
          }
          cur = cur.parentElement;
        }
        let r = 255;
        let g = 255;
        let b = 255;
        for (let i = layers.length - 1; i >= 0; i--) {
          const [lr, lg, lb, a] = layers[i];
          r = lr * a + r * (1 - a);
          g = lg * a + g * (1 - a);
          b = lb * a + b * (1 - a);
        }
        return [r, g, b];
      };

      const relLuminance = ([r, g, b]: [number, number, number]): number => {
        const toLinear = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return (
          0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
        );
      };

      const fgEl = findVisible(fgSel);
      if (!fgEl) {
        throw new Error(
          `Visible element not found for contrast check: ${fgSel}`,
        );
      }
      const bgEl = bgSel ? findVisible(bgSel) : fgEl;
      if (!bgEl) {
        throw new Error(`Visible background element not found: ${bgSel}`);
      }

      const fgStyle = getComputedStyle(fgEl);
      const [fr, fg, fb, fa] = parseColor(fgStyle.color);
      const bgRgb = resolveEffectiveBg(bgEl);
      const fgRgb: [number, number, number] = [
        fr * fa + bgRgb[0] * (1 - fa),
        fg * fa + bgRgb[1] * (1 - fa),
        fb * fa + bgRgb[2] * (1 - fa),
      ];

      const l1 = relLuminance(fgRgb);
      const l2 = relLuminance(bgRgb);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

      return {
        ratio: Math.round(ratio * 100) / 100,
        fg: `rgb(${Math.round(fgRgb[0])}, ${Math.round(fgRgb[1])}, ${Math.round(fgRgb[2])})`,
        bg: `rgb(${Math.round(bgRgb[0])}, ${Math.round(bgRgb[1])}, ${Math.round(bgRgb[2])})`,
      };
    },
    { fgSel: fgSelector, bgSel: bgSelector },
  );
}

export async function captureVisualSnapshot(
  page: Page,
  testInfo: TestInfo,
  name: string,
): Promise<void> {
  const artifactPath = join(
    process.cwd(),
    "test-results",
    "visual-screenshots",
    testInfo.project.name,
    `${name}.png`,
  );
  mkdirSync(dirname(artifactPath), { recursive: true });
  await page.screenshot({
    path: artifactPath,
    fullPage: true,
    animations: "disabled",
  });
  await testInfo.attach(`${testInfo.project.name}-${name}`, {
    path: artifactPath,
    contentType: "image/png",
  });

  // Enforce strict pixel-diff baseline on canonical Linux Chromium project
  if (testInfo.project.name === "chromium") {
    await expect(page).toHaveScreenshot(`${name}.png`, {
      fullPage: true,
      animations: "disabled",
    });
  }
}

export function buildDeterministicClients(
  nowIso = FIXED_VISUAL_TIME.toISOString(),
) {
  const createdIso = "2026-01-15T10:00:00.000Z";

  return [
    {
      id: 101,
      name: "client_with_very_long_32char_nam",
      enabled: true,
      ipv4Address: "10.8.0.2",
      ipv6Address: "fdcc:ad94:bacf:61a3::2a:2",
      createdAt: createdIso,
      updatedAt: createdIso,
      expiresAt: null,
      latestHandshakeAt: nowIso,
      // WireGuard server-side semantics:
      // transferTx = sent by server = client Download (500 MB)
      // transferRx = received by server = client Upload (100 MB)
      transferRx: 100_000_000,
      transferTx: 500_000_000,
      persistentKeepalive: 25,
      endpoint: "203.0.113.10:51820",
      presetId: 1,
      preset: {
        id: 1,
        name: "default",
        mode: "WIREGUARD",
        isDefault: true,
      },
    },
    {
      id: 102,
      name: "socks5-proxy-peer",
      enabled: true,
      ipv4Address: "10.8.0.3",
      ipv6Address: "fdcc:ad94:bacf:61a3::2a:3",
      createdAt: createdIso,
      updatedAt: createdIso,
      expiresAt: null,
      latestHandshakeAt: nowIso,
      // transferTx = 80 MB Download, transferRx = 20 MB Upload
      transferRx: 20_000_000,
      transferTx: 80_000_000,
      persistentKeepalive: 0,
      endpoint: null,
      presetId: 2,
      preset: {
        id: 2,
        name: "socks5-media",
        mode: "SOCKS5",
        isDefault: false,
      },
    },
    {
      id: 103,
      name: "disabled-stale-peer",
      enabled: false,
      ipv4Address: "10.8.0.4",
      ipv6Address: "fdcc:ad94:bacf:61a3::2a:4",
      createdAt: createdIso,
      updatedAt: createdIso,
      expiresAt: null,
      // Recent handshake timestamp, but client is disabled — must NOT count as online
      latestHandshakeAt: nowIso,
      transferRx: 0,
      transferTx: 0,
      persistentKeepalive: 25,
      endpoint: null,
      presetId: 1,
      preset: {
        id: 1,
        name: "default",
        mode: "WIREGUARD",
        isDefault: true,
      },
    },
  ];
}
