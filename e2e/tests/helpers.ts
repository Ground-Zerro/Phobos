import { expect, type Page, type TestInfo } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

export const BASE_URL =
  process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:51831";
export const SETUP_BASE_URL = process.env.E2E_SETUP_BASE_URL || "";
export const ADMIN_USERNAME = process.env.E2E_USERNAME || "admin";
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD || "PhobosE2E!2026";
export const ASSERT_VISUAL_SNAPSHOTS =
  process.env.E2E_VISUAL_SNAPSHOTS === "true";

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
    pageErrors.push(err.message || String(err));
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Ignore expected browser network logs for intentional 401 checks
      if (text.includes("status of 401")) return;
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

export async function loginAsAdmin(
  page: Page,
  baseUrl = BASE_URL,
  username = ADMIN_USERNAME,
  password = ADMIN_PASSWORD,
): Promise<void> {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.locator("#login-username").fill(username);
  await page.locator("#login-password").fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 20_000 });
  await expect(page.locator("main")).toBeVisible();
}

export async function setLocale(
  page: Page,
  locale: "en" | "ru" | "zh-CN" | "de",
  baseUrl = BASE_URL,
): Promise<void> {
  const url = new URL(baseUrl);
  await page.context().addCookies([
    {
      name: "i18n_redirected",
      value: locale,
      domain: url.hostname,
      path: "/",
    },
  ]);
  await page.reload({ waitUntil: "networkidle" });
}

export async function setTheme(
  page: Page,
  theme: "light" | "dark",
  baseUrl = BASE_URL,
): Promise<void> {
  const url = new URL(baseUrl);
  await page.context().addCookies([
    {
      name: "theme",
      value: theme,
      domain: url.hostname,
      path: "/",
    },
  ]);
  await page.reload({ waitUntil: "networkidle" });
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
        // Composite from bottom up over white/dark canvas fallback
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

      const fgEl = document.querySelector(fgSel);
      if (!fgEl) {
        throw new Error(`Element not found for contrast check: ${fgSel}`);
      }
      const bgEl = bgSel ? document.querySelector(bgSel) : fgEl;
      if (!bgEl) {
        throw new Error(`Background element not found: ${bgSel}`);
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
  // Always save a full-page artifact for CI inspection
  const artifactPath = join(
    process.cwd(),
    "test-results",
    "visual-screenshots",
    `${name}.png`,
  );
  mkdirSync(dirname(artifactPath), { recursive: true });
  await page.screenshot({
    path: artifactPath,
    fullPage: true,
    animations: "disabled",
  });
  await testInfo.attach(name, {
    path: artifactPath,
    contentType: "image/png",
  });

  // Run strict pixel diff when snapshots are enabled or baseline exists
  const snapshotPath = testInfo.snapshotPath(`${name}.png`);
  if (ASSERT_VISUAL_SNAPSHOTS || existsSync(snapshotPath)) {
    await expect(page).toHaveScreenshot(`${name}.png`, {
      fullPage: true,
      animations: "disabled",
    });
  }
}

export function buildDeterministicClients() {
  const nowIso = new Date().toISOString();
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
      transferRx: 104_857_600, // 100 MiB uploaded by client
      transferTx: 524_288_000, // 500 MiB downloaded by client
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
      transferRx: 20_971_520, // 20 MiB uploaded
      transferTx: 83_886_080, // 80 MiB downloaded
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
