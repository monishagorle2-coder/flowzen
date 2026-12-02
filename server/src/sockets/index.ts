import http from "http";
import { Server } from "socket.io";
import { env } from "../config/env";
import {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from "./events";
import { socketAuthMiddleware } from "./socket.middleware";
import { registerWorkspaceHandlers } from "./workspace.handler";
import { getSocketService, SocketService } from "./socket.service";

export function initSocketServer(
  httpServer: http.Server
): Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData> {
  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  >(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      credentials: true,
    },
  });

  io.use(socketAuthMiddleware);

  io.on("connection", (socket) => {
    registerWorkspaceHandlers(socket, io);
  });

  getSocketService().setIO(io);
  return io;
}

export { getSocketService, SocketService };
export * from "./events";
export * from "./socket.middleware";
export * from "./workspace.handler";
