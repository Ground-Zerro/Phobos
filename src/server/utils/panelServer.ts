import {
  Server as HttpServer,
  type IncomingMessage,
  type RequestListener,
  type ServerResponse,
} from 'node:http';
import { Server as HttpsServer } from 'node:https';
import { Server as NetServer, type Socket } from 'node:net';

const TLS_HANDSHAKE_RECORD = 0x16;
const FIRST_BYTE_TIMEOUT_MS = 10_000;

export type PanelTls = { cert: string; key: string };

function redirectToHttps(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host;
  if (!host) {
    res.writeHead(400).end();
    return;
  }
  res.writeHead(308, { location: `https://${host}${req.url}` }).end();
}

function routeByFirstByte(secure: HttpsServer, plain: HttpServer) {
  return (socket: Socket) => {
    const drop = () => socket.destroy();
    socket.setTimeout(FIRST_BYTE_TIMEOUT_MS, drop);
    socket.on('error', drop);
    socket.once('readable', () => {
      const head = socket.read(1) as Buffer | null;
      socket.setTimeout(0);
      socket.off('timeout', drop);
      socket.off('error', drop);
      if (!head) {
        socket.destroy();
        return;
      }
      socket.unshift(head);
      const target = head[0] === TLS_HANDSHAKE_RECORD ? secure : plain;
      target.emit('connection', socket);
    });
  };
}

export function createPanelServer(
  handler: RequestListener,
  tls: PanelTls | null
): NetServer {
  if (!tls) return new HttpServer(handler);
  return new NetServer(
    routeByFirstByte(
      new HttpsServer(tls, handler),
      new HttpServer(redirectToHttps)
    )
  );
}
