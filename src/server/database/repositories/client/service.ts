import { eq, sql, or, like, and } from 'drizzle-orm';
import { containsCidr, parseCidr } from 'cidr-tools';
import { client } from './schema';
import type { ClientCreateType, ClientType, UpdateClientType } from './types';
import { Repository } from '#db/repository';
import type { DBExecutor, DBType } from '#db/sqlite';
import { WG_INTERFACE_NAME, userConfig, wgInterface } from '#db/schema';
import { resolvePreset } from '#db/repositories/obfuscatorPreset/resolve';
import { assertSocks5Capacity } from '#db/repositories/obfuscatorPreset/capacity';

const PUBLIC_CLIENT_SHAPE = {
  with: {
    installLink: true,
    preset: {
      columns: { id: true, name: true, isDefault: true, mode: true },
    },
  },
  columns: {
    privateKey: false,
    preSharedKey: false,
  },
} as const;

const nameFilter = or(
  like(client.name, sql.placeholder('filter')),
  like(client.ipv4Address, sql.placeholder('filter')),
  like(client.ipv6Address, sql.placeholder('filter'))
);

function createPreparedStatement(db: DBType) {
  return {
    findAll: db.query.client
      .findMany({ with: { installLink: true } })
      .prepare(),
    findAllPublic: db.query.client.findMany(PUBLIC_CLIENT_SHAPE).prepare(),
    findAllPublicFiltered: db.query.client
      .findMany({ ...PUBLIC_CLIENT_SHAPE, where: nameFilter })
      .prepare(),
    findByUserId: db.query.client
      .findMany({
        ...PUBLIC_CLIENT_SHAPE,
        where: eq(client.userId, sql.placeholder('userId')),
      })
      .prepare(),
    findByUserIdFiltered: db.query.client
      .findMany({
        ...PUBLIC_CLIENT_SHAPE,
        where: and(eq(client.userId, sql.placeholder('userId')), nameFilter),
      })
      .prepare(),
    findById: db.query.client
      .findFirst({ where: eq(client.id, sql.placeholder('id')) })
      .prepare(),
    delete: db
      .delete(client)
      .where(eq(client.id, sql.placeholder('id')))
      .prepare(),
  };
}

function withDates<T extends { createdAt: string; updatedAt: string }>(
  rows: T[]
) {
  return rows.map((row) => ({
    ...row,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  }));
}

function filterPattern(filter: string) {
  return `%${filter}%`;
}

async function assertNameUnique(
  executor: DBExecutor,
  name: string,
  excludeId?: ID
) {
  const normalized = normalizeClientName(name);
  const rows = await executor.query.client
    .findMany({ columns: { id: true, name: true } })
    .execute();
  const duplicate = rows.find(
    (c) => c.id !== excludeId && normalizeClientName(c.name) === normalized
  );
  if (duplicate) {
    throw createError({
      statusCode: 409,
      statusMessage: `A client named "${duplicate.name}" already exists. Client names must be unique (case-insensitive).`,
    });
  }
}

async function requirePreset(
  executor: DBExecutor,
  presetId: number | null | undefined
) {
  const preset = await resolvePreset(executor, presetId ?? null);
  if (presetId != null && preset?.id !== presetId) {
    throw createError({
      statusCode: 400,
      statusMessage: `Obfuscator preset ${presetId} not found`,
    });
  }
  return preset;
}

async function uniqueSocks5Credentials(executor: DBExecutor) {
  for (;;) {
    const credentials = generateSocks5Credentials();
    const taken = await executor.query.client
      .findFirst({
        where: eq(client.socks5Login, credentials.socks5Login),
        columns: { id: true },
      })
      .execute();
    if (!taken) return credentials;
  }
}

async function assignSocks5Credentials(executor: DBExecutor, id: ID) {
  const credentials = await uniqueSocks5Credentials(executor);
  await executor
    .update(client)
    .set(credentials)
    .where(eq(client.id, id))
    .execute();
  return credentials;
}

async function loadInterface(executor: DBExecutor) {
  const iface = await executor.query.wgInterface
    .findFirst({ where: eq(wgInterface.name, WG_INTERFACE_NAME) })
    .execute();
  if (!iface) {
    throw new Error('WireGuard interface not found');
  }
  return iface;
}

export class ClientService extends Repository<
  ReturnType<typeof createPreparedStatement>
> {
  constructor(db: DBType) {
    super(db, createPreparedStatement);
  }

  getAll() {
    return this.statements.findAll.execute();
  }

  async getAllPublic() {
    return withDates(await this.statements.findAllPublic.execute());
  }

  async getAllPublicFiltered(filter: string) {
    return withDates(
      await this.statements.findAllPublicFiltered.execute({
        filter: filterPattern(filter),
      })
    );
  }

  async getForUser(userId: ID) {
    return withDates(await this.statements.findByUserId.execute({ userId }));
  }

  async getForUserFiltered(userId: ID, filter: string) {
    return withDates(
      await this.statements.findByUserIdFiltered.execute({
        userId,
        filter: filterPattern(filter),
      })
    );
  }

  get(id: ID) {
    return this.statements.findById.execute({ id });
  }

  provisionSocks5Members() {
    return this.db.transaction(async (tx) => {
      const presets = await tx.query.obfuscatorPreset
        .findMany({ columns: { id: true, mode: true, isDefault: true } })
        .execute();
      const socks5Presets = new Set(
        presets.filter((p) => p.mode === 'SOCKS5').map((p) => p.id)
      );
      const defaultPresetId = presets.find((p) => p.isDefault)?.id;
      const rows = await tx.query.client
        .findMany({
          where: eq(client.enabled, true),
          columns: {
            id: true,
            presetId: true,
            socks5Login: true,
            socks5Password: true,
          },
        })
        .execute();

      const members = [];
      for (const row of rows) {
        const presetId = row.presetId ?? defaultPresetId;
        if (presetId === undefined || !socks5Presets.has(presetId)) continue;
        const credentials =
          row.socks5Login && row.socks5Password
            ? {
                socks5Login: row.socks5Login,
                socks5Password: row.socks5Password,
              }
            : await assignSocks5Credentials(tx, row.id);
        members.push({ presetId, ...credentials });
      }
      return members;
    });
  }

  async create(userId: ID, { name, expiresAt, presetId }: ClientCreateType) {
    const privateKey = await wg.generatePrivateKey();
    const publicKey = await wg.getPublicKey(privateKey);
    const preSharedKey = await wg.generatePreSharedKey();

    return this.db.transaction(async (tx) => {
      await assertNameUnique(tx, name);
      const iface = await loadInterface(tx);

      const config = await tx.query.userConfig
        .findFirst({ where: eq(userConfig.id, iface.name) })
        .execute();
      if (!config) {
        throw new Error('WireGuard interface configuration not found');
      }

      const addresses = await tx.query.client
        .findMany({ columns: { ipv4Address: true, ipv6Address: true } })
        .execute();
      const ipv4Address = nextIP(
        4,
        parseCidr(iface.ipv4Cidr),
        new Set(addresses.map((a) => a.ipv4Address))
      );
      const ipv6Address = nextIP(
        6,
        parseCidr(iface.ipv6Cidr),
        new Set(addresses.map((a) => a.ipv6Address))
      );

      const preset = await requirePreset(tx, presetId);
      const isSocks5 = preset?.mode === 'SOCKS5';

      const created = await tx
        .insert(client)
        .values({
          name,
          userId,
          interfaceId: iface.name,
          presetId: presetId ?? null,
          ...(isSocks5
            ? await uniqueSocks5Credentials(tx)
            : { socks5Login: null, socks5Password: null }),
          expiresAt,
          privateKey,
          publicKey,
          preSharedKey,
          ipv4Address,
          ipv6Address,
          mtu: config.defaultMtu,
          persistentKeepalive: config.defaultPersistentKeepalive,
          serverAllowedIps: [],
          enabled: true,
        })
        .returning({ clientId: client.id })
        .execute();
      await assertSocks5Capacity(tx, presetId ?? null);
      return created;
    });
  }

  toggle(id: ID, enabled: boolean) {
    return this.db.transaction(async (tx) => {
      const [toggled] = await tx
        .update(client)
        .set({ enabled })
        .where(eq(client.id, id))
        .returning({ presetId: client.presetId })
        .execute();
      if (enabled && toggled) {
        await assertSocks5Capacity(tx, toggled.presetId);
      }
    });
  }

  async ensureSocks5Credentials(
    id: ID
  ): Promise<{ login: string; password: string }> {
    const current = await this.get(id);
    if (current?.socks5Login && current.socks5Password) {
      return { login: current.socks5Login, password: current.socks5Password };
    }
    const { socks5Login, socks5Password } = await this.db.transaction((tx) =>
      assignSocks5Credentials(tx, id)
    );
    return { login: socks5Login, password: socks5Password };
  }

  delete(id: ID) {
    return this.statements.delete.execute({ id });
  }

  update(id: ID, data: UpdateClientType) {
    return this.db.transaction(async (tx) => {
      await assertNameUnique(tx, data.name, id);
      const iface = await loadInterface(tx);

      if (!containsCidr(iface.ipv4Cidr, data.ipv4Address)) {
        throw createError({
          statusCode: 400,
          statusMessage: `IPv4 address ${data.ipv4Address} is not within the interface subnet ${iface.ipv4Cidr}. Widen the WireGuard IPv4 subnet under Admin → Network Interface to use this range.`,
        });
      }

      if (!containsCidr(iface.ipv6Cidr, data.ipv6Address)) {
        throw createError({
          statusCode: 400,
          statusMessage: `IPv6 address ${data.ipv6Address} is not within the interface subnet ${iface.ipv6Cidr}. Widen the WireGuard IPv6 subnet under Admin → Network Interface to use this range.`,
        });
      }

      const values: Partial<ClientType> = { ...data };
      const preset = await requirePreset(tx, data.presetId);
      if (preset?.mode === 'SOCKS5') {
        const current = await tx.query.client
          .findFirst({
            where: eq(client.id, id),
            columns: { socks5Login: true, socks5Password: true },
          })
          .execute();
        if (!current?.socks5Login || !current.socks5Password) {
          Object.assign(values, await uniqueSocks5Credentials(tx));
        }
      } else {
        values.socks5Login = null;
        values.socks5Password = null;
      }

      await tx.update(client).set(values).where(eq(client.id, id)).execute();
      if (data.enabled) {
        await assertSocks5Capacity(tx, data.presetId);
      }
    });
  }
}
