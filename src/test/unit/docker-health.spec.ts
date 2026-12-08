import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const check = fileURLToPath(
  new URL('../../../docker/healthcheck.sh', import.meta.url)
);

test.each([
  { http: 'https', wg: 'up', status: 0 },
  { http: 'http', wg: 'up', status: 0 },
  { http: 'none', wg: 'up', status: 1 },
  { http: 'http', wg: 'down', status: 1 },
])('reports readiness for $http and WireGuard $wg', ({ http, wg, status }) => {
  const path = mkdtempSync(join(tmpdir(), 'phobos-health-'));
  try {
    writeFileSync(
      join(path, 'curl'),
      `#!/bin/sh\nfor url do :; done\n[ "$url" = "$TEST_HTTP://127.0.0.1:51831/healthz" ] && printf '200'\n`,
      { mode: 0o700 }
    );
    writeFileSync(
      join(path, 'wg'),
      `#!/bin/sh\n[ "$*" = 'show wg0 listen-port' ] && [ "$TEST_WG" = up ]\n`,
      { mode: 0o700 }
    );
    const result = spawnSync('/bin/sh', [check], {
      env: {
        ...process.env,
        PATH: `${path}:${process.env.PATH}`,
        PORT: '51831',
        TEST_HTTP: http,
        TEST_WG: wg,
      },
    });
    expect(result.status).toBe(status);
  } finally {
    rmSync(path, { force: true, recursive: true });
  }
});
