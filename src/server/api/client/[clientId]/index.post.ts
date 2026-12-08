import { ClientUpdateSchema } from '#db/repositories/client/types';

export default defineClientHandler('update', async ({ event, client }) => {
  const data = await readValidatedBody(
    event,
    validateZod(ClientUpdateSchema, event)
  );
  await Database.clients.update(client.id, data);
  PhobosPackage.invalidate(client.id);
  await WireGuard.saveConfig();
  await Obfuscator.applyAll();
  return { success: true };
});
