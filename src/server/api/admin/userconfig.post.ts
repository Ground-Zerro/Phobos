import { UserConfigUpdateSchema } from '#db/repositories/userConfig/types';

export default definePermissionEventHandler(
  'admin',
  'any',
  async ({ event }) => {
    const data = await readValidatedBody(
      event,
      validateZod(UserConfigUpdateSchema, event)
    );
    const { host } = await Database.userConfigs.get();
    if (data.host !== host) {
      await assertHostPointsToServer(event, data.host);
    }
    await Database.userConfigs.update(data);
    PhobosPackage.invalidate();
    await WireGuard.saveConfig();
    return { success: true };
  }
);
