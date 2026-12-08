const LOOPBACK_ADDRESS = /^(?:127\.|::1$|::ffff:127\.)/;

export default defineEventHandler((event) => {
  if (!LOOPBACK_ADDRESS.test(getRequestIP(event) ?? '')) {
    throw createError({ statusCode: 404 });
  }
  setHeader(event, 'Cache-Control', 'no-store');
  if (!isBackendReady()) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Service unavailable',
    });
  }
  return { status: 'ok' };
});
