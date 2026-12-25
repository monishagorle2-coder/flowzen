import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Application } from "express";
import { io as createIoClient, type Socket } from "socket.io-client";
import { initSocketServer } from "../../src/sockets";
import { AUTH_COOKIE_NAME } from "../../src/utils/cookie";

export interface EphemeralSocketTestHarness {
  port: number;
  url: string;
  connectClient: (options?: {
    token?: string;
    origin?: string;
    extraHeaders?: Record<string, string>;
  }) => Promise<Socket>;
  close: () => Promise<void>;
}

/**
 * Starts Express + Socket.io on an OS-assigned ephemeral localhost port (listen(0))
 * so concurrent or sequential integration suites never experience fixed-port collisions.
 */
export async function createEphemeralSocketServer(
  app: Application
): Promise<EphemeralSocketTestHarness> {
  const httpServer = http.createServer(app);
  const io = initSocketServer(httpServer);
  const trackedSockets: Socket[] = [];

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(0, "127.0.0.1", () => resolve());
  });

  const address = httpServer.address() as AddressInfo | null;
  if (!address || typeof address.port !== "number") {
    throw new Error("Failed to acquire ephemeral port for Socket.io test server");
  }

  const port = address.port;
  const url = `http://127.0.0.1:${port}`;
  const defaultOrigin = process.env.CLIENT_URL || "http://localhost:3000";

  const connectClient: EphemeralSocketTestHarness["connectClient"] = ({
    token,
    origin = defaultOrigin,
    extraHeaders = {},
  } = {}) => {
    return new Promise<Socket>((resolve, reject) => {
      const headers: Record<string, string> = {
        Origin: origin,
        ...extraHeaders,
      };
      if (token) {
        headers.Cookie = `${AUTH_COOKIE_NAME}=${token}`;
      }

      const client = createIoClient(url, {
        extraHeaders: headers,
        transports: ["websocket"],
        reconnection: false,
      });
      trackedSockets.push(client);

      const timer = setTimeout(() => {
        client.disconnect();
        reject(new Error(`Socket.io test client connection timeout on ${url}`));
      }, 8000);

      client.once("connect", () => {
        clearTimeout(timer);
        resolve(client);
      });

      client.once("connect_error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  };

  const close = async (): Promise<void> => {
    for (const sock of trackedSockets) {
      try {
        sock.removeAllListeners();
        sock.disconnect();
      } catch {
        // Ignore already-closed sockets
      }
    }
    trackedSockets.length = 0;

    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });

    if (httpServer.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
  };

  return { port, url, connectClient, close };
}
