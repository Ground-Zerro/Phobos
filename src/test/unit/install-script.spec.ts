import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PhobosPackage } from '../../server/utils/PhobosPackage';

vi.mock('~~/server/utils/TlsInfo', () => ({}));

const client = { name: 'Router', id: 7 };
const TOOLS = ['cp', 'mkdir', 'rm', 'tar', 'gzip', 'chmod', 'stat', 'dirname'];

let workspace: string;

function which(tool: string) {
  return spawnSync('/bin/sh', ['-c', `command -v ${tool}`])
    .stdout.toString()
    .trim();
}

function buildPackage(fakeBin: string) {
  const root = PhobosPackage.filename(client).replace(/\.tar\.gz$/, '');
  const source = join(workspace, 'source');
  mkdirSync(join(source, root), { recursive: true });
  writeFileSync(
    join(source, root, 'install-router.sh'),
    '#!/bin/sh\n{ pwd; stat -c %a "$(dirname "$PWD")"; } > "$REPORT"\nexit "$TEST_EXIT"\n',
    { mode: 0o755 }
  );
  const archive = join(workspace, 'package.tar.gz');
  spawnSync('tar', ['czf', archive, '-C', source, root]);
  writeFileSync(
    join(fakeBin, 'curl'),
    '#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\ncp "$TEST_PACKAGE" "$out"\n',
    { mode: 0o755 }
  );
  return archive;
}

function runInstaller(path: string, exitCode: number) {
  const fakeBin = join(workspace, 'fake-bin');
  const archive = buildPackage(fakeBin);
  const report = join(workspace, 'report');
  const script = PhobosPackage.installScript(
    client,
    'token',
    'http://panel.test'
  );
  const result = spawnSync('/bin/sh', ['-c', script], {
    env: {
      PATH: `${fakeBin}:${path}`,
      REPORT: report,
      TEST_EXIT: String(exitCode),
      TEST_PACKAGE: archive,
    },
  });
  const [cwd, mode] = readFileSync(report, 'utf8').trim().split('\n');
  return { status: result.status, directory: join(cwd!, '..'), mode };
}

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'phobos-installer-'));
  mkdirSync(join(workspace, 'fake-bin'));
});

afterEach(() => rmSync(workspace, { recursive: true, force: true }));

describe.runIf(process.platform === 'linux')('install script', () => {
  test.each([0, 3])(
    'unpacks into a private directory and removes it on exit code %s',
    (exitCode) => {
      const { status, directory, mode } = runInstaller(
        process.env.PATH ?? '',
        exitCode
      );

      expect(status).toBe(exitCode);
      expect(directory).toMatch(/^\/tmp\/phobos_install\.[A-Za-z0-9]{6}$/);
      expect(mode).toBe('700');
      expect(existsSync(directory)).toBe(false);
    }
  );

  test('falls back to a private directory when mktemp is unavailable', () => {
    const tools = join(workspace, 'tools');
    mkdirSync(tools);
    for (const tool of TOOLS) symlinkSync(which(tool), join(tools, tool));

    const { status, directory, mode } = runInstaller(tools, 0);

    expect(status).toBe(0);
    expect(directory).toMatch(/^\/tmp\/phobos_install_\d+$/);
    expect(mode).toBe('700');
    expect(existsSync(directory)).toBe(false);
  });
});
