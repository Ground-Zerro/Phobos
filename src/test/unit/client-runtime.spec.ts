import { createClient } from '@libsql/client';
import { describe, expect, test } from 'vitest';
import {
  advanceClientRuntime,
  clientSeriesKey,
  compileSqlLikePattern,
  computeCounterRate,
  matchSqlLike,
  matchesClientFilter,
  sessionScopeKey,
  TRANSFER_HISTORY_LENGTH,
  type ClientRuntimeInput,
} from '../../app/utils/clientRuntime';
import { formatTimeAgo, resolveTimeagoLocale } from '../../app/utils/timeago';

function makeClient(
  overrides: Partial<ClientRuntimeInput> = {}
): ClientRuntimeInput {
  return {
    enabled: true,
    publicKey: 'wg-pub-key-1',
    socks5Login: null,
    transferRx: 0,
    transferTx: 0,
    preset: { id: 1, mode: 'WIREGUARD' },
    ...overrides,
  };
}

describe('computeCounterRate (D1 & D2)', () => {
  test('normalizes delta bytes by actual elapsed time across multi-second and sub-second intervals', () => {
    // Baseline at t = 1000ms
    const s1 = computeCounterRate(null, null, 1000, 1000);
    expect(s1).toEqual({ sample: { bytes: 1000, sampledAt: 1000 }, rate: 0 });

    // +4000 bytes over 2.0s => 2000 B/s (not 4000 B/s)
    const s2 = computeCounterRate(s1.sample, s1.rate, 5000, 3000);
    expect(s2).toEqual({
      sample: { bytes: 5000, sampledAt: 3000 },
      rate: 2000,
    });

    // +500 bytes over 250ms (e.g. refresh right after mutation) => 2000 B/s
    const s3 = computeCounterRate(s2.sample, s2.rate, 5500, 3250);
    expect(s3).toEqual({
      sample: { bytes: 5500, sampledAt: 3250 },
      rate: 2000,
    });

    // Delayed response / skipped poll tick: +7000 bytes over 3.5s => 2000 B/s
    const s4 = computeCounterRate(s3.sample, s3.rate, 12500, 6750);
    expect(s4).toEqual({
      sample: { bytes: 12500, sampledAt: 6750 },
      rate: 2000,
    });
  });

  test('never divides by zero when timestamp does not advance', () => {
    const s1 = computeCounterRate(null, null, 1000, 5000);
    const s2 = computeCounterRate(s1.sample, s1.rate, 2000, 5000);
    expect(s2.rate).toBe(0);
    expect(Number.isFinite(s2.rate)).toBe(true);
    expect(s2.sample).toEqual({ bytes: 1000, sampledAt: 5000 });
  });

  test('handles missing counters (null) without resetting baseline to 0 (D2: 1000 -> null -> 1050)', () => {
    const s1 = computeCounterRate(null, null, 1000, 0);
    expect(s1.rate).toBe(0);

    // Missing runtime sample: rate becomes null, previous valid sample preserved
    const s2 = computeCounterRate(s1.sample, s1.rate, null, 1000);
    expect(s2.rate).toBeNull();
    expect(s2.sample).toEqual({ bytes: 1000, sampledAt: 0 });

    // Recovery after 2s gap: +50 bytes / 2s => 25 B/s (never 1050 B/s spike)
    const s3 = computeCounterRate(s2.sample, s2.rate, 1050, 2000);
    expect(s3.rate).toBe(25);
    expect(s3.sample).toEqual({ bytes: 1050, sampledAt: 2000 });
  });

  test('treats initial null -> value as baseline (0 B/s) rather than spike', () => {
    const s1 = computeCounterRate(null, null, null, 0);
    expect(s1).toEqual({ sample: null, rate: null });

    const s2 = computeCounterRate(s1.sample, s1.rate, 1050, 1000);
    expect(s2).toEqual({ sample: { bytes: 1050, sampledAt: 1000 }, rate: 0 });
  });

  test('distinguishes genuine 0 counter from null and handles real counter resets', () => {
    const s1 = computeCounterRate(null, null, 0, 0);
    expect(s1.rate).toBe(0);

    const s2 = computeCounterRate(s1.sample, s1.rate, 500, 1000);
    expect(s2.rate).toBe(500);

    // Counter drops (peer/obfuscator restarted): re-baseline cleanly with 0 B/s
    const s3 = computeCounterRate(s2.sample, s2.rate, 120, 2000);
    expect(s3).toEqual({ sample: { bytes: 120, sampledAt: 2000 }, rate: 0 });

    // Subsequent growth after reset calculates rate normally
    const s4 = computeCounterRate(s3.sample, s3.rate, 420, 3000);
    expect(s4.rate).toBe(300);
  });
});

describe('advanceClientRuntime', () => {
  test('tracks both RX and TX for WireGuard and SOCKS5 and records null gaps in chart series', () => {
    const s5Base = makeClient({
      preset: { id: 2, mode: 'SOCKS5' },
      socks5Login: 's5user1',
      transferRx: 2000,
      transferTx: 4000,
    });

    const r1 = advanceClientRuntime(undefined, s5Base, 0, true);
    expect(r1.transferRxCurrent).toBe(0);
    expect(r1.transferTxCurrent).toBe(0);
    expect(r1.transferRxHistory).toHaveLength(TRANSFER_HISTORY_LENGTH);

    // Missing SOCKS5 stats tick
    const r2 = advanceClientRuntime(
      r1,
      { ...s5Base, transferRx: null, transferTx: null },
      1000,
      true
    );
    expect(r2.transferRxCurrent).toBeNull();
    expect(r2.transferTxCurrent).toBeNull();
    expect(r2.transferRxSeries[0]!.data.at(-1)).toBeNull();
    expect(r2.transferTxSeries[0]!.data.at(-1)).toBeNull();

    // Recovered tick at t = 2000ms: +100 RX / 2s = 50 B/s, +400 TX / 2s = 200 B/s
    const r3 = advanceClientRuntime(
      r2,
      { ...s5Base, transferRx: 2100, transferTx: 4400 },
      2000,
      true
    );
    expect(r3.transferRxCurrent).toBe(50);
    expect(r3.transferTxCurrent).toBe(200);
    expect(r3.transferRxSeries[0]!.data.at(-2)).toBeNull();
    expect(r3.transferRxSeries[0]!.data.at(-1)).toBe(50);
    expect(r3.transferTxSeries[0]!.data.at(-1)).toBe(200);
  });

  test('starts a fresh series on protocol mode switch, peer identity change, or disable/enable', () => {
    const wg = makeClient({ transferRx: 10_000, transferTx: 20_000 });
    const r1 = advanceClientRuntime(undefined, wg, 0, true);
    const r2 = advanceClientRuntime(
      r1,
      { ...wg, transferRx: 12_000, transferTx: 24_000 },
      1000,
      true
    );
    expect(r2.transferRxCurrent).toBe(2000);
    expect(r2.transferTxCurrent).toBe(4000);

    // Mode switches to SOCKS5 -> must re-baseline cleanly
    const s5 = makeClient({
      preset: { id: 2, mode: 'SOCKS5' },
      socks5Login: 's5login',
      transferRx: 50_000,
      transferTx: 80_000,
    });
    expect(clientSeriesKey(s5)).not.toBe(clientSeriesKey(wg));
    const r3 = advanceClientRuntime(r2, s5, 2000, true);
    expect(r3.transferRxCurrent).toBe(0);
    expect(r3.transferTxCurrent).toBe(0);
    expect(r3.transferRxSeries[0]!.data.every((v) => v === 0)).toBe(true);

    // Rotating SOCKS5 login also resets the series
    const s5Rotated = { ...s5, socks5Login: 's5login-new', transferTx: 99_000 };
    const r4 = advanceClientRuntime(r3, s5Rotated, 3000, false);
    expect(r4.transferTxCurrent).toBe(0);
  });

  test('F1: ignores repeated cached server snapshots without shifting baseline, then computes exact rate on next fresh snapshot', () => {
    const base = makeClient({
      transferTx: 1000,
      transferRx: 200,
      runtimeSampledAt: 1000,
    });

    // 1. Fresh snapshot taken at server t=1000
    const r1 = advanceClientRuntime(undefined, base, 1000, true);
    expect(r1.transferTxCurrent).toBe(0);

    // 2. Cached server snapshot (same runtimeSampledAt=1000) received at client t=1490
    const r2 = advanceClientRuntime(r1, base, 1490, true);
    expect(r2.transferTxCurrent).toBe(0);
    expect(r2.txSample).toEqual({ bytes: 1000, sampledAt: 1000 });

    // 3. Next fresh server snapshot at t=1505 (+505 bytes over 505ms => exact 1000 B/s, NOT 33667 B/s)
    const r3 = advanceClientRuntime(
      r2,
      { ...base, transferTx: 1505, transferRx: 705, runtimeSampledAt: 1505 },
      1505,
      true
    );
    expect(r3.transferTxCurrent).toBe(1000);
    expect(r3.transferRxCurrent).toBe(1000);

    // 4. Fresh idle server snapshot at t=2505 (same counters, newer timestamp => 0 B/s)
    const r4 = advanceClientRuntime(
      r3,
      { ...base, transferTx: 1505, transferRx: 705, runtimeSampledAt: 2505 },
      2505,
      true
    );
    expect(r4.transferTxCurrent).toBe(0);
    expect(r4.transferRxCurrent).toBe(0);
  });

  test('F2: re-initializes counters and chart history when moving between SOCKS5 presets with the same login and higher counter', () => {
    const preset1 = makeClient({
      preset: { id: 1, mode: 'SOCKS5' },
      socks5Login: 'shared01',
      transferRx: 400,
      transferTx: 1000,
      runtimeSampledAt: 1000,
    });

    const r1 = advanceClientRuntime(undefined, preset1, 1000, true);
    const r2 = advanceClientRuntime(
      r1,
      {
        ...preset1,
        transferRx: 900,
        transferTx: 2000,
        runtimeSampledAt: 2000,
      },
      2000,
      true
    );
    expect(r2.transferTxCurrent).toBe(1000);

    // Move same client (same login!) to SOCKS5 preset #2 with higher counter (7000 > 2000)
    const preset2 = makeClient({
      preset: { id: 2, mode: 'SOCKS5' },
      socks5Login: 'shared01',
      transferRx: 3000,
      transferTx: 7000,
      runtimeSampledAt: 3000,
    });
    expect(clientSeriesKey(preset2)).not.toBe(clientSeriesKey(preset1));

    const r3 = advanceClientRuntime(r2, preset2, 3000, true);
    expect(r3.transferTxCurrent).toBe(0);
    expect(r3.transferRxCurrent).toBe(0);
    expect(r3.transferTxSeries[0]!.data.every((v) => v === 0)).toBe(true);
    expect(r3.txSample).toEqual({ bytes: 7000, sampledAt: 3000 });
  });
});

describe('matchesClientFilter SQL LIKE parity & complexity (F3, G1, G2)', () => {
  const rows = [
    {
      id: 1,
      name: 'Laptop-Office',
      ipv4Address: '10.8.0.15',
      ipv6Address: 'fdcc:ad94::15',
    },
    {
      id: 2,
      name: 'phone_1',
      ipv4Address: '10.8.10.15',
      ipv6Address: 'fdcc:ad94::20',
    },
    {
      id: 3,
      name: 'alpha.beta',
      ipv4Address: '10x8x0x15',
      ipv6Address: 'fdcc:0000::2',
    },
    {
      id: 4,
      name: 'Écho',
      ipv4Address: '10.8.0.40',
      ipv6Address: 'fdcc:ad94::40',
    },
    {
      id: 5,
      name: 'A😀B',
      ipv4Address: '10.8.0.50',
      ipv6Address: 'fdcc:ad94::50',
    },
    {
      id: 6,
      name: 'Привет-Дом',
      ipv4Address: '10.8.0.60',
      ipv6Address: 'fdcc:ad94::60',
    },
    {
      id: 7,
      name: 'Café_🚀_1',
      ipv4Address: '10.8.0.70',
      ipv6Address: 'fdcc:ad94::70',
    },
    {
      id: 8,
      name: 'e\u0301-decomposed',
      ipv4Address: '10.8.0.80',
      ipv6Address: 'fdcc:ad94::80',
    },
    {
      id: 9,
      name: 'a'.repeat(32),
      ipv4Address: '10.8.0.90',
      ipv6Address: 'fdcc:ad94::90',
    },
  ];

  test('differential parity with real @libsql/client across ASCII, legacy Unicode, code points, and separated wildcards (F3, G2)', async () => {
    const db = createClient({ url: ':memory:' });
    await db.execute(
      'CREATE TABLE clients (id INTEGER PRIMARY KEY, name TEXT, ipv4 TEXT, ipv6 TEXT)'
    );
    for (const r of rows) {
      await db.execute({
        sql: 'INSERT INTO clients (id, name, ipv4, ipv6) VALUES (?, ?, ?, ?)',
        args: [r.id, r.name, r.ipv4Address, r.ipv6Address],
      });
    }

    const queries = [
      // Original F3 ASCII & IPv6 cases
      'Laptop%Office',
      '10.8._.15',
      '%',
      '_',
      ' OFFICE ',
      '10.8.0.15',
      'FDCC:AD94',
      '%%%%Office',
      'alpha.beta',
      'nonexistent',
      // G2: ASCII-only case folding & Unicode code-point semantics on legacy names
      'écho',
      'Écho',
      'ÉCHO',
      'A_B',
      'A__B',
      'a_b',
      '😀',
      'привет',
      'Привет',
      'ПРИВЕТ',
      'café_%_1',
      'cafÉ',
      'Café___1',
      'E_',
      'E__decomposed',
      'E___decomposed',
      // Regex metacharacters treated literally
      '[a-z]',
      '(office)',
      'a+b',
      '^Laptop',
      '15$',
      'a\\b',
      // G1: Separated wildcard patterns (both non-matching and matching)
      'a%'.repeat(4) + 'b',
      'a%'.repeat(7) + 'b',
      'a%'.repeat(9) + 'b',
      'a%'.repeat(11) + 'b',
      'a%'.repeat(11),
      '%a%a%a%',
    ];

    for (const q of queries) {
      const pattern = `%${q.trim()}%`;
      const sqlResult = await db.execute({
        sql: 'SELECT id FROM clients WHERE name LIKE ? OR ipv4 LIKE ? OR ipv6 LIKE ? ORDER BY id',
        args: [pattern, pattern, pattern],
      });
      const sqlIds = sqlResult.rows.map((r) => Number(r.id));
      const compiled = compileSqlLikePattern(q);
      const uiIds = rows
        .filter((r) => matchesClientFilter(r, compiled))
        .map((r) => r.id);
      expect(uiIds, `Parity mismatch for query "${q}"`).toEqual(sqlIds);
    }

    // Explicit G2 assertions from Codex regression report
    expect(matchesClientFilter(rows[3]!, 'écho')).toBe(false);
    expect(matchesClientFilter(rows[3]!, 'Écho')).toBe(true);
    expect(matchesClientFilter(rows[4]!, 'A_B')).toBe(true);
    expect(matchesClientFilter(rows[4]!, 'A__B')).toBe(false);
    expect(matchesClientFilter(rows[4]!, 'a_b')).toBe(true);

    // Explicit F3 wildcard & empty query assertions
    expect(matchesClientFilter(rows[0]!, 'Laptop%Office')).toBe(true);
    expect(matchesClientFilter(rows[0]!, '10.8._.15')).toBe(true);
    expect(matchesClientFilter(rows[1]!, '10.8._.15')).toBe(false);
    expect(matchesClientFilter(rows[2]!, '10.8.0.15')).toBe(false);
    expect(matchesClientFilter(rows[0]!, '')).toBe(true);
    expect(matchesClientFilter(rows[0]!, '   ')).toBe(true);
    db.close();
  });

  test('G1: handles pathological separated wildcard patterns deterministically in bounded O(n * m) time without backtracking', () => {
    expect(compileSqlLikePattern('')).toBeNull();
    expect(compileSqlLikePattern('   ')).toBeNull();
    expect(compileSqlLikePattern('%')?.matchAll).toBe(true);
    expect(compileSqlLikePattern('%%%%%')?.matchAll).toBe(true);

    // Consecutive `%` collapse so token count is strictly bounded
    const collapsed = compileSqlLikePattern('a%%%%%b')!;
    expect(collapsed.matchAll).toBe(false);
    expect(collapsed.tokens.length).toBe(5); // [ANY, 'a', ANY, 'b', ANY]

    // Exact Codex pathological reproduction: valid 32-char name + separated `a%` groups + missing tail literal
    const validName = 'a'.repeat(32);
    for (const groups of [4, 7, 9, 11, 15]) {
      const negative = compileSqlLikePattern('a%'.repeat(groups) + 'b')!;
      const positive = compileSqlLikePattern('a%'.repeat(groups))!;
      expect(negative.tokens.length).toBeLessThanOrEqual(groups * 2 + 3);
      expect(matchSqlLike(validName, negative)).toBe(false);
      expect(matchSqlLike(validName, positive)).toBe(true);
    }

    // Algorithmic scale check: 100 clients with 32-char `a` names against 15 separated wildcard groups
    const hundredClients = Array.from({ length: 100 }, (_, idx) => ({
      name: idx === 0 ? 'a'.repeat(32) : `${'a'.repeat(30)}${idx % 10}a`,
      ipv4Address: `10.8.${Math.floor(idx / 250)}.${(idx % 250) + 2}`,
      ipv6Address: `fdcc:ad94::${idx + 2}`,
    }));
    const batchStartedAt = performance.now();
    const compiled15 = compileSqlLikePattern('a%'.repeat(15) + 'b')!;
    const batchMatches = hundredClients.filter((c) =>
      matchesClientFilter(c, compiled15)
    );
    const batchElapsedMs = performance.now() - batchStartedAt;
    expect(batchMatches).toHaveLength(0);
    expect(batchElapsedMs).toBeLessThan(50);

    // Extreme backtracking killer: 60 separated `%` groups against 200-char text
    // (would require ~2^60 steps in a backtracking regex engine, completes in <1ms in O(n * m) DP)
    const longText = 'a'.repeat(200);
    const extremePattern = compileSqlLikePattern('a%'.repeat(60) + 'b')!;
    const startedAt = performance.now();
    expect(matchSqlLike(longText, extremePattern)).toBe(false);
    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(50);
  });

  test('sessionScopeKey distinguishes user ID, username, and role', () => {
    expect(sessionScopeKey(null)).toBeNull();
    expect(sessionScopeKey({ id: 1, username: 'admin', role: 1 })).not.toBe(
      sessionScopeKey({ id: 1, username: 'admin', role: 2 })
    );
  });
});

describe('timeago locale formatting (S3)', () => {
  test('maps Phobos locales and formats localized relative timestamps', () => {
    expect(resolveTimeagoLocale('en')).toBe('en_US');
    expect(resolveTimeagoLocale('ru')).toBe('ru');
    expect(resolveTimeagoLocale('zh-CN')).toBe('zh_CN');
    expect(resolveTimeagoLocale('zh-HK')).toBe('zh-HK');
    expect(resolveTimeagoLocale('unknown')).toBe('en_US');

    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    expect(formatTimeAgo(fiveMinAgo, 'en')).toContain('minute');
    expect(formatTimeAgo(fiveMinAgo, 'ru')).toContain('мин');
    expect(formatTimeAgo(fiveMinAgo, 'zh-CN')).toContain('分钟');
    expect(formatTimeAgo(fiveMinAgo, 'de')).toContain('Minuten');
  });
});
