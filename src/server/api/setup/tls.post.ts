export default defineSetupEventHandler('tls', async ({ event }) => {
  const body = await readValidatedBody(
    event,
    validateZod(TlsModeSchema, event)
  );
  await applyTlsMode(body);
  await Database.general.setSetupStep(0);
  if (body.mode !== 'skip') {
    scheduleNodeRestart();
  }
  return { success: true };
});
