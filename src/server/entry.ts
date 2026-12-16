import { toNodeListener } from 'h3';
import { useNitroApp } from 'nitropack/runtime';
import { WG_ENV } from './utils/config';
import { createPanelServer } from './utils/panelServer';
import { readActiveTlsCert } from './utils/TlsInfo';

const nitroApp = useNitroApp();
const tls = readActiveTlsCert();
const host = process.env.HOST;
const port = Number(WG_ENV.PORT);
const server = createPanelServer(toNodeListener(nitroApp.h3App), tls);

server.listen({ host, port }, () => {
  console.log(`Listening on ${tls ? 'https' : 'http'}://${host}:${port}`);
});

for (const type of ['unhandledRejection', 'uncaughtException'] as const) {
  process.on(type, (error: Error) => {
    console.error(`[${type}]`, error);
    nitroApp.captureError(error, { tags: [type] });
  });
}

async function shutdown() {
  server.close();
  try {
    await nitroApp.hooks.callHook('close');
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
