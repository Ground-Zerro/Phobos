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
import type { UpdateClientType } from '../../server/database/repositories/client/types';
import { SOCKS5_PRESET_MEMBER_LIMIT } from '../../server/database/repositories/obfuscatorPreset/capacity';
import { ObfuscatorPresetService } from '../../server/database/repositories/obfuscatorPreset/service';
import { nextIP } from '../../server/utils/ip';
import { normalizeClientName } from '../../shared/utils/clientName';

await vi.hoisted(async () => {
  const helpers = await import('../../server/utils/types');
  for (const [name, value] of Object.entries(helpers)) {
    vi.stubGlobal(name, value);
  }
});
vi.mock('#db/repository', () => import('../../server/database/repository'));
vi.mock('#db/schema', () => import('../../server/database/schema'));
vi.mock(
  '#db/repositories/obfuscatorPreset/resolve',
  () => import('../../server/database/repositories/obfuscatorPreset/resolve')
);
vi.mock(
  '#db/repositories/obfuscatorPreset/capacity',
  () => import('../../server/database/repositories/obfuscatorPreset/capacity')
);
vi.mock(
  '#shared/utils/obfuscation',
  () => import('../../shared/utils/obfuscation')
);

const migrationsFolder = fileURLToPath(
  new URL('../../server/database/migrations', import.meta.url)
);

let directory: string;
let sqlite: ReturnType<typeof createClient>;
let clients: ClientService;
let presets: ObfuscatorPresetService;
let nextAddress = 2;
let nextBulk = 0;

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
      `fdcc:ad94:bacf:61a4::cafe:${address}`,
      enabled ? 1 : 0,
    ],
  });
  return Number(result.rows[0]!.id);
}

async function fill(presetId: number | null, count: number) {
  await sqlite.execute({
    sql: `INSERT INTO clients_table (user_id, interface_id, preset_id, name, ipv4_address, ipv6_address, private_key, public_key, pre_shared_key, server_allowed_ips, persistent_keepalive, mtu, enabled)
          WITH RECURSIVE seq(n) AS (SELECT ? UNION ALL SELECT n + 1 FROM seq WHERE n < ?)
          SELECT 1, 'wg0', ?, 'bulk-' || n, '10.9.' || (n / 256) || '.' || (n % 256), 'fdcd::' || n, 'private', 'public', 'psk', '[]', 25, 1420, 1 FROM seq`,
    args: [nextBulk + 1, nextBulk + count, presetId],
  });
  nextBulk += count;
}

async function addPreset(id: number, mode: 'WIREGUARD' | 'SOCKS5') {
  await sqlite.execute({
    sql: "INSERT INTO obfuscator_presets_table (id, name, is_default, ext_port, source_if, key, masking, obfuscate_bytes, dummy, verbose, client_wg_local_port, mode, client_local_port) VALUES (?, ?, 0, ?, '0.0.0.0', 'key', 'NONE', 0, 0, 'error', 13256, ?, 1080)",
    args: [
      id,
      `preset-${id}`,
      mode === 'SOCKS5' ? 51860 + id : 51820 + id,
      mode,
    ],
  });
}

async function edit(
  id: number,
  presetId: number | null,
  name: string
): Promise<UpdateClientType> {
  const row = await clients.get(id);
  if (!row) throw new Error(`client ${id} is missing`);
  return {
    name,
    enabled: true,
    expiresAt: row.expiresAt,
    ipv4Address: row.ipv4Address,
    ipv6Address: row.ipv6Address,
    preUp: row.preUp,
    postUp: row.postUp,
    preDown: row.preDown,
    postDown: row.postDown,
    allowedIps: row.allowedIps,
    serverAllowedIps: row.serverAllowedIps,
    firewallIps: row.firewallIps,
    mtu: row.mtu,
    persistentKeepalive: row.persistentKeepalive,
    serverEndpoint: row.serverEndpoint,
    dns: row.dns,
    presetId,
  };
}

async function scalar(query: string) {
  const result = await sqlite.execute(query);
  return result.rows[0]![0];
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
  nextBulk = 0;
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
  presets = new ObfuscatorPresetService(db);
  vi.stubGlobal('createError', (input: { statusMessage: string }) =>
    Object.assign(new Error(input.statusMessage), input)
  );
  vi.stubGlobal('nextIP', nextIP);
  vi.stubGlobal('normalizeClientName', normalizeClientName);
  vi.stubGlobal('wg', {
    generatePrivateKey: async () => 'private',
    getPublicKey: async () => 'public',
    generatePreSharedKey: async () => 'psk',
  });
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

const full = new RegExp(
  `limited to ${SOCKS5_PRESET_MEMBER_LIMIT} enabled clients`
);

test('keeps a SOCKS5 preset within the member limit when clients change', async () => {
  const outsider = await addClient(1);
  const member = await addClient(2);
  const dormant = await addClient(2, { enabled: false });
  await fill(2, SOCKS5_PRESET_MEMBER_LIMIT - 2);

  await clients.create(1, { name: 'last', expiresAt: null, presetId: 2 });
  await expect(
    clients.create(1, { name: 'extra', expiresAt: null, presetId: 2 })
  ).rejects.toThrow(full);
  expect(
    await scalar("SELECT count(*) FROM clients_table WHERE name = 'extra'")
  ).toBe(0);
  await clients.create(1, { name: 'elsewhere', expiresAt: null, presetId: 1 });

  await expect(clients.toggle(dormant, true)).rejects.toThrow(full);
  await expect(
    clients.update(outsider, await edit(outsider, 2, 'outsider'))
  ).rejects.toThrow(full);
  expect(
    await scalar(`SELECT enabled FROM clients_table WHERE id = ${dormant}`)
  ).toBe(0);
  expect(
    await scalar(`SELECT preset_id FROM clients_table WHERE id = ${outsider}`)
  ).toBe(1);

  await clients.update(member, await edit(member, 2, 'renamed'));
  await clients.toggle(member, false);
  await clients.toggle(dormant, true);
  expect(
    await scalar(
      'SELECT count(*) FROM clients_table WHERE preset_id = 2 AND enabled = 1'
    )
  ).toBe(SOCKS5_PRESET_MEMBER_LIMIT);
});

test('keeps a SOCKS5 preset within the member limit when presets change', async () => {
  await addPreset(3, 'WIREGUARD');
  await fill(3, SOCKS5_PRESET_MEMBER_LIMIT + 1);
  await expect(presets.update(3, { mode: 'SOCKS5' })).rejects.toThrow(full);
  expect(
    await scalar('SELECT mode FROM obfuscator_presets_table WHERE id = 3')
  ).toBe('WIREGUARD');

  await fill(null, SOCKS5_PRESET_MEMBER_LIMIT - 1);
  await addClient(2);
  const spare = await addClient(2);
  await expect(presets.setDefault(2)).rejects.toThrow(full);
  expect(
    await scalar('SELECT id FROM obfuscator_presets_table WHERE is_default = 1')
  ).toBe(1);

  await clients.toggle(spare, false);
  await presets.setDefault(2);
  await addPreset(4, 'WIREGUARD');
  await addClient(4);
  await expect(presets.delete(4)).rejects.toThrow(full);
  expect(
    await scalar('SELECT count(*) FROM obfuscator_presets_table WHERE id = 4')
  ).toBe(1);

  await sqlite.execute(
    'UPDATE clients_table SET enabled = 0 WHERE preset_id = 3'
  );
  await presets.update(3, { mode: 'SOCKS5' });
});
