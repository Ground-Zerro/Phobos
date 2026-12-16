import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import {
  request as httpRequest,
  type ClientRequest,
  type IncomingMessage,
  type RequestListener,
} from 'node:http';
import {
  request as httpsRequest,
  type RequestOptions as HttpsRequestOptions,
} from 'node:https';
import { connect, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  createPanelServer,
  type PanelTls,
} from '../../server/utils/panelServer';

const handler: RequestListener = (req, res) => {
  res.end(`panel ${req.url}`);
};

let tls: PanelTls;

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'phobos-panel-'));
  try {
    const cert = join(dir, 'cert.pem');
    const key = join(dir, 'key.pem');
    const result = spawnSync('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
    ]);
    expect(result.status).toBe(0);
    tls = { cert: readFileSync(cert, 'utf8'), key: readFileSync(key, 'utf8') };
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

async function listen(server: Server) {
  await new Promise<void>((resolve) =>
    server.listen({ host: '127.0.0.1', port: 0 }, resolve)
  );
  return (server.address() as AddressInfo).port;
}

type Reply = { status?: number; location?: string; body: string };
type Send = (
  options: HttpsRequestOptions,
  callback: (res: IncomingMessage) => void
) => ClientRequest;

function get(send: Send, port: number, path: string) {
  return new Promise<Reply>((resolve, reject) => {
    send(
      { host: '127.0.0.1', port, path, rejectUnauthorized: false },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            location: res.headers.location,
            body,
          })
        );
      }
    )
      .on('error', reject)
      .end();
  });
}

function rawExchange(port: number, payload: string) {
  return new Promise<string>((resolve, reject) => {
    let reply = '';
    const socket = connect({ host: '127.0.0.1', port }, () =>
      socket.end(payload)
    );
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => (reply += chunk));
    socket.on('close', () => resolve(reply));
    socket.on('error', reject);
  });
}

describe('panel server with TLS', () => {
  let server: Server;
  let port: number;

  beforeAll(async () => {
    server = createPanelServer(handler, tls);
    port = await listen(server);
  });

  afterAll(() => {
    server.close();
  });

  test('serves HTTPS requests with the panel handler', async () => {
    const reply = await get(httpsRequest, port, '/login?next=1');
    expect(reply).toMatchObject({ status: 200, body: 'panel /login?next=1' });
  });

  test('redirects plain HTTP on the same port to HTTPS', async () => {
    const reply = await get(httpRequest, port, '/login?next=1');
    expect(reply.status).toBe(308);
    expect(reply.location).toBe(`https://127.0.0.1:${port}/login?next=1`);
  });

  test('rejects plain HTTP without a Host header', async () => {
    const reply = await rawExchange(port, 'GET / HTTP/1.0\r\n\r\n');
    expect(reply).toMatch(/^HTTP\/1\.1 400 /);
  });
});

test('serves plain HTTP when no certificate is active', async () => {
  const server = createPanelServer(handler, null);
  try {
    const port = await listen(server);
    const reply = await get(httpRequest, port, '/setup');
    expect(reply).toMatchObject({ status: 200, body: 'panel /setup' });
  } finally {
    server.close();
  }
});
