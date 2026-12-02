import { Socket, Server } from "socket.io";
import { prisma } from "../config/prisma";
import {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from "./events";

export function getWorkspaceRoomName(workspaceId: string): string {
  return `workspace:${workspaceId}`;
}

/**
 * Removes any socket from the workspace room whose user is no longer an active WorkspaceMember.
 * Emits workspace:error (code: MEMBERSHIP_REVOKED) to revoked sockets.
 */
export async function pruneStaleWorkspaceMembers(
  io: Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  workspaceId: string
): Promise<void> {
  const roomName = getWorkspaceRoomName(workspaceId);
  const roomSockets = io.sockets.adapter.rooms.get(roomName);
  if (!roomSockets || roomSockets.size === 0) return;

  const socketUserPairs: Array<{ socketId: string; userId: string }> = [];
  for (const socketId of roomSockets) {
    const s = io.sockets.sockets.get(socketId);
    if (s && s.data.user?.id) {
      socketUserPairs.push({ socketId, userId: s.data.user.id });
    }
  }

  if (socketUserPairs.length === 0) return;

  const distinctUserIds = [...new Set(socketUserPairs.map((p) => p.userId))];

  const activeMemberships = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      userId: { in: distinctUserIds },
    },
    select: { userId: true },
  });

  const activeUserSet = new Set(activeMemberships.map((m) => m.userId));

  for (const pair of socketUserPairs) {
    if (!activeUserSet.has(pair.userId)) {
      const staleSocket = io.sockets.sockets.get(pair.socketId);
      if (staleSocket) {
        staleSocket.leave(roomName);
        staleSocket.emit("workspace:error", {
          message: "Workspace membership has been revoked.",
          code: "MEMBERSHIP_REVOKED",
        });
      }
    }
  }
}

export function registerWorkspaceHandlers(
  socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  _io: Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>
): void {
  socket.on("join:workspace", async (payload, callback) => {
    try {
      const workspaceId = payload?.workspaceId?.trim();
      if (!workspaceId) {
        socket.emit("workspace:error", {
          message: "Workspace ID is required.",
          code: "INVALID_WORKSPACE_ID",
        });
        if (callback) callback({ success: false, error: "Workspace ID is required" });
        return;
      }

      const membership = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId,
            userId: socket.data.user.id,
          },
        },
        select: { id: true, role: true },
      });

      if (!membership) {
        socket.emit("workspace:error", {
          message: "Access denied: You are not a member of this workspace.",
          code: "NOT_A_MEMBER",
        });
        if (callback) callback({ success: false, error: "Access denied" });
        return;
      }

      const roomName = getWorkspaceRoomName(workspaceId);
      socket.join(roomName);
      if (callback) callback({ success: true, workspaceId });
    } catch {
      socket.emit("workspace:error", {
        message: "Failed to join workspace room.",
        code: "JOIN_ERROR",
      });
      if (callback) callback({ success: false, error: "Internal error" });
    }
  });

  socket.on("leave:workspace", (payload, callback) => {
    const workspaceId = payload?.workspaceId?.trim();
    if (workspaceId) {
      socket.leave(getWorkspaceRoomName(workspaceId));
    }
    if (callback) callback({ success: true, workspaceId });
  });
}
