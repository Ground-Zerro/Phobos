import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as schema from '../../server/database/schema';
import { ClientService } from '../../server/database/repositories/client/service';

vi.mock('#db/repository', () => import('../../server/database/repository'));
vi.mock('#db/schema', () => import('../../server/database/schema'));
vi.mock(
  '#db/repositories/obfuscatorPreset/resolve',
  () => import('../../server/database/repositories/obfuscatorPreset/resolve')
);

const migrationsFolder = fileURLToPath(
  new URL('../../server/database/migrations', import.meta.url)
);

let directory: string;
let sqlite: ReturnType<typeof createClient>;
let clients: ClientService;
let nextAddress = 2;

async function addClient(
  presetId: number | null,
  {
    enabled = true,
    login = null,
    password = null,
  }: { enabled?: boolean; login?: string | null; password?: string | null } = {}
) {
  const address = nextAddress++;
  const result = await sqlite.execute({
    sql: `INSERT INTO clients_table (user_id, interface_id, preset_id, socks5_login, socks5_password, name, ipv4_address, ipv6_address, private_key, public_key, pre_shared_key, server_allowed_ips, persistent_keepalive, mtu, enabled)
          VALUES (1, 'wg0', ?, ?, ?, ?, ?, ?, 'private', 'public', 'psk', '[]', 25, 1420, ?) RETURNING id`,
    args: [
      presetId,
      login,
      password,
      `client-${address}`,
      `10.8.0.${address}`,
      `fdcc::${address}`,
      enabled ? 1 : 0,
    ],
  });
  return Number(result.rows[0]!.id);
}

async function credentialsOf(id: number) {
  const result = await sqlite.execute({
    sql: 'SELECT socks5_login, socks5_password FROM clients_table WHERE id = ?',
    args: [id],
  });
  return result.rows[0];
}

beforeEach(async () => {
  nextAddress = 2;
  directory = mkdtempSync(join(tmpdir(), 'phobos-db-'));
  sqlite = createClient({ url: `file:${join(directory, 'test.db')}` });
  const db = drizzle({ client: sqlite, schema });
  await migrate(db, { migrationsFolder });
  await sqlite.execute(
    "INSERT INTO users_table (id, username, password, name, role, totp_verified, enabled) VALUES (1, 'admin', 'hash', 'Admin', 1, 0, 1)"
  );
  await sqlite.execute(
    "INSERT INTO obfuscator_presets_table (id, name, is_default, ext_port, source_if, key, masking, obfuscate_bytes, dummy, verbose, client_wg_local_port, mode, client_local_port) VALUES (2, 'proxy', 0, 51862, '0.0.0.0', 'key', 'NONE', 0, 0, 'error', 13256, 'SOCKS5', 1080)"
  );
  clients = new ClientService(db);
  vi.stubGlobal('generateSocks5Credentials', () => ({
    socks5Login: `L${nextAddress++}`,
    socks5Password: 'generated-password',
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  sqlite.close();
  rmSync(directory, { recursive: true, force: true });
});

test('rejects duplicate SOCKS5 logins at the database level', async () => {
  await addClient(2, { login: 'same', password: 'one' });
  await expect(
    addClient(2, { login: 'same', password: 'two' })
  ).rejects.toThrow(/UNIQUE constraint failed: clients_table\.socks5_login/);
  await addClient(1);
  await addClient(1);
});

test('provisions credentials for every enabled member of a SOCKS5 preset', async () => {
  const ready = await addClient(2, { login: 'ready', password: 'secret' });
  const missing = await addClient(2);
  const disabled = await addClient(2, { enabled: false });
  const onDefault = await addClient(null);
  const onWireGuard = await addClient(1, { login: 'stale', password: 'old' });

  const members = await clients.provisionSocks5Members();

  const provisioned = await credentialsOf(missing);
  expect(provisioned?.socks5_password).toBe('generated-password');
  expect(members).toEqual([
    { presetId: 2, socks5Login: 'ready', socks5Password: 'secret' },
    {
      presetId: 2,
      socks5Login: provisioned?.socks5_login,
      socks5Password: 'generated-password',
    },
  ]);
  expect((await credentialsOf(ready))?.socks5_login).toBe('ready');
  expect((await credentialsOf(disabled))?.socks5_login).toBeNull();
  expect((await credentialsOf(onDefault))?.socks5_login).toBeNull();
  expect((await credentialsOf(onWireGuard))?.socks5_login).toBe('stale');

  await sqlite.execute('UPDATE obfuscator_presets_table SET is_default = 0');
  await sqlite.execute(
    'UPDATE obfuscator_presets_table SET is_default = 1 WHERE id = 2'
  );
  const afterDefaultChange = await clients.provisionSocks5Members();
  expect(afterDefaultChange.map((member) => member.socks5Login)).toContain(
    (await credentialsOf(onDefault))?.socks5_login
  );
  expect(afterDefaultChange).toHaveLength(3);
});

test('regenerates a login that is already taken', async () => {
  const taken = await addClient(2, { login: 'taken', password: 'secret' });
  const generate = vi
    .fn()
    .mockReturnValueOnce({ socks5Login: 'taken', socks5Password: 'first' })
    .mockReturnValue({ socks5Login: 'fresh', socks5Password: 'second' });
  vi.stubGlobal('generateSocks5Credentials', generate);
  const id = await addClient(2);

  await expect(clients.ensureSocks5Credentials(id)).resolves.toEqual({
    login: 'fresh',
    password: 'second',
  });
  expect(generate).toHaveBeenCalledTimes(2);
  expect((await credentialsOf(taken))?.socks5_password).toBe('secret');
});
