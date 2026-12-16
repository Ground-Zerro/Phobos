const CHECK_INTERVAL_MS = 60 * 60 * 1000;

export default defineNitroPlugin((nitroApp) => {
  async function tick() {
    try {
      if (await renewExpiringSelfSigned()) {
        console.log('[tlsRenewal] self-signed certificate renewed, restarting');
        scheduleNodeRestart();
      }
    } catch (e) {
      console.warn(
        `[tlsRenewal] renewal check failed: ${(e as Error).message}`
      );
    }
  }

  const timer = setInterval(tick, CHECK_INTERVAL_MS);

  nitroApp.hooks.hook('close', () => {
    clearInterval(timer);
  });
});
