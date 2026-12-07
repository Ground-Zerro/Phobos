import { isBackendReady } from '../utils/Database';

export default defineEventHandler((event) => {
  setHeader(event, 'Cache-Control', 'no-store');
  if (!isBackendReady() || !Obfuscator.hasRunningPresets()) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Service unavailable',
    });
  }
  return { status: 'ok' };
});
