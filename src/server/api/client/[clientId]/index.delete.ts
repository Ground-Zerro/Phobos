export default defineClientHandler('delete', async ({ client }) => {
  await Database.clients.delete(client.id);
  PhobosPackage.invalidate(client.id);
  await WireGuard.saveConfig();
  await Obfuscator.applyAll();
  return { success: true };
});
