export default defineEventHandler(async (event) => {
  const url = getRequestURL(event);

  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_i18n/') ||
    url.pathname.startsWith('/_nuxt/') ||
    url.pathname.startsWith('/__nuxt') ||
    url.pathname === '/healthz' ||
    url.pathname === '/favicon.ico'
  ) {
    return;
  }

  const { step, done } = await Database.general.getSetupStep();
  if (!done) {
    const parsedSetup = url.pathname.match(/\/setup\/(\d)/);
    if (!parsedSetup) {
      return sendRedirect(event, `/setup/1`, 302);
    }
    if (step.toString() === parsedSetup[1]) {
      return;
    }
    return sendRedirect(event, `/setup/${step}`, 302);
  }

  if (url.pathname.startsWith('/setup/')) {
    return sendRedirect(event, '/login', 302);
  }
});
