import type { H3Event } from 'h3';
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

async function loadHandlers({ address }: { address: string }) {
  const backendReady = vi.fn();
  const getSetupStep = vi.fn().mockResolvedValue({ step: 0, done: false });
  const sendRedirect = vi.fn();
  const setHeader = vi.fn();
  const location = { path: '/healthz' };
  vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  vi.stubGlobal('getRequestURL', () => new URL(location.path, 'http://host'));
  vi.stubGlobal('getRequestIP', () => address);
  vi.stubGlobal('sendRedirect', sendRedirect);
  vi.stubGlobal('setHeader', setHeader);
  vi.stubGlobal('createError', (error: object) => error);
  vi.stubGlobal('isBackendReady', backendReady);
  vi.stubGlobal('Database', { general: { getSetupStep } });
  const { default: setup } = await import('../../server/middleware/setup');
  const { default: health } = await import('../../server/routes/healthz.get');
  return {
    backendReady,
    getSetupStep,
    health,
    location,
    sendRedirect,
    setHeader,
    setup,
  };
}

test.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])(
  'serves readiness from %s independently of the first-time setup redirects',
  async (address) => {
    const event = {} as H3Event;
    const {
      backendReady,
      getSetupStep,
      health,
      location,
      sendRedirect,
      setHeader,
      setup,
    } = await loadHandlers({ address });

    backendReady.mockReturnValue(false);
    await expect(setup(event)).resolves.toBeUndefined();
    expect(() => health(event)).toThrow(
      expect.objectContaining({ statusCode: 503 })
    );

    backendReady.mockReturnValue(true);
    expect(health(event)).toEqual({ status: 'ok' });
    expect(setHeader).toHaveBeenLastCalledWith(
      event,
      'Cache-Control',
      'no-store'
    );
    expect(getSetupStep).not.toHaveBeenCalled();
    expect(sendRedirect).not.toHaveBeenCalled();

    location.path = '/';
    await setup(event);
    expect(sendRedirect).toHaveBeenCalledExactlyOnceWith(
      event,
      '/setup/1',
      302
    );
  }
);

test.each(['203.0.113.7', '172.17.0.1', '::ffff:10.0.0.2', undefined])(
  'hides readiness from %s',
  async (address) => {
    const { backendReady, health } = await loadHandlers({
      address: address as string,
    });
    backendReady.mockReturnValue(true);

    expect(() => health({} as H3Event)).toThrow(
      expect.objectContaining({ statusCode: 404 })
    );
  }
);
