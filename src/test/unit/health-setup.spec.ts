import type { H3Event } from 'h3';
import { afterEach, expect, test, vi } from 'vitest';

const { backendReady } = vi.hoisted(() => ({ backendReady: vi.fn() }));
vi.mock('../../server/utils/Database', () => ({
  isBackendReady: backendReady,
}));

afterEach(() => vi.unstubAllGlobals());

test('serves readiness independently of the first-time setup redirects', async () => {
  const getSetupStep = vi.fn().mockResolvedValue({ step: 0, done: false });
  const sendRedirect = vi.fn();
  const setHeader = vi.fn();
  let path = '/healthz';
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('getRequestURL', () => new URL(path, 'http://localhost'));
  vi.stubGlobal('sendRedirect', sendRedirect);
  vi.stubGlobal('setHeader', setHeader);
  vi.stubGlobal('createError', (error: object) => error);
  vi.stubGlobal('Database', { general: { getSetupStep } });
  vi.stubGlobal('Obfuscator', { hasRunningPresets: () => true });
  const { default: setup } = await import('../../server/middleware/setup');
  const { default: health } = await import('../../server/routes/healthz.get');
  const event = {} as H3Event;

  backendReady.mockReturnValue(false);
  await expect(setup(event)).resolves.toBeUndefined();
  expect(() => health(event)).toThrow(
    expect.objectContaining({ statusCode: 503 })
  );
  expect(getSetupStep).not.toHaveBeenCalled();
  expect(sendRedirect).not.toHaveBeenCalled();

  backendReady.mockReturnValue(true);
  await expect(setup(event)).resolves.toBeUndefined();
  expect(health(event)).toEqual({ status: 'ok' });
  expect(getSetupStep).not.toHaveBeenCalled();
  expect(setHeader).toHaveBeenLastCalledWith(
    event,
    'Cache-Control',
    'no-store'
  );

  path = '/';
  await setup(event);
  expect(sendRedirect).toHaveBeenCalledExactlyOnceWith(event, '/setup/1', 302);
});
