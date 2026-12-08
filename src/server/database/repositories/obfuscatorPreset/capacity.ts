import { and, count, eq, isNull, or } from 'drizzle-orm';
import type { DBExecutor } from '../../sqlite';
import { client } from '../client/schema';
import { resolvePreset } from './resolve';

export const SOCKS5_PRESET_MEMBER_LIMIT = 400;

export async function assertSocks5Capacity(
  executor: DBExecutor,
  presetId: number | null
) {
  const preset = await resolvePreset(executor, presetId);
  if (preset?.mode !== 'SOCKS5') return;

  const assigned = eq(client.presetId, preset.id);
  const [members] = await executor
    .select({ total: count() })
    .from(client)
    .where(
      and(
        eq(client.enabled, true),
        preset.isDefault ? or(assigned, isNull(client.presetId)) : assigned
      )
    )
    .execute();
  if (members!.total > SOCKS5_PRESET_MEMBER_LIMIT) {
    throw createError({
      statusCode: 409,
      statusMessage: `SOCKS5 preset "${preset.name}" is limited to ${SOCKS5_PRESET_MEMBER_LIMIT} enabled clients. Move clients to another preset or disable some of them first.`,
    });
  }
}
