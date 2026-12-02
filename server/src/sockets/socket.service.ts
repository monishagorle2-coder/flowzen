import { Server } from "socket.io";
import {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
  TaskCreatedPayload,
  TaskUpdatedPayload,
  TaskStatusChangedPayload,
  TaskDeletedPayload,
} from "./events";
import { AITracePayload } from "../modules/telemetry/telemetry.types";
import { getWorkspaceRoomName, pruneStaleWorkspaceMembers } from "./workspace.handler";

export class SocketService {
  private io: Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  > | null = null;

  setIO(
    io: Server<
      ClientToServerEvents,
      ServerToClientEvents,
      InterServerEvents,
      SocketData
    >
  ): void {
    this.io = io;
  }

  getIO(): Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  > | null {
    return this.io;
  }

  async emitTaskCreated(workspaceId: string, payload: TaskCreatedPayload): Promise<void> {
    if (!this.io) return;
    try {
      await pruneStaleWorkspaceMembers(this.io, workspaceId);
      this.io.to(getWorkspaceRoomName(workspaceId)).emit("task:created", payload);
    } catch (err) {
      console.error("[SocketService] emitTaskCreated error:", err);
    }
  }

  async emitTaskUpdated(workspaceId: string, payload: TaskUpdatedPayload): Promise<void> {
    if (!this.io) return;
    try {
      await pruneStaleWorkspaceMembers(this.io, workspaceId);
      this.io.to(getWorkspaceRoomName(workspaceId)).emit("task:updated", payload);
    } catch (err) {
      console.error("[SocketService] emitTaskUpdated error:", err);
    }
  }

  async emitTaskStatusChanged(
    workspaceId: string,
    payload: TaskStatusChangedPayload
  ): Promise<void> {
    if (!this.io) return;
    try {
      await pruneStaleWorkspaceMembers(this.io, workspaceId);
      this.io.to(getWorkspaceRoomName(workspaceId)).emit("task:statusChanged", payload);
    } catch (err) {
      console.error("[SocketService] emitTaskStatusChanged error:", err);
    }
  }

  async emitTaskDeleted(workspaceId: string, payload: TaskDeletedPayload): Promise<void> {
    if (!this.io) return;
    try {
      await pruneStaleWorkspaceMembers(this.io, workspaceId);
      this.io.to(getWorkspaceRoomName(workspaceId)).emit("task:deleted", payload);
    } catch (err) {
      console.error("[SocketService] emitTaskDeleted error:", err);
    }
  }

  async emitAITrace(workspaceId: string, payload: AITracePayload): Promise<void> {
    if (!this.io) return;
    try {
      await pruneStaleWorkspaceMembers(this.io, workspaceId);
      this.io.to(getWorkspaceRoomName(workspaceId)).emit("ai:trace", payload);
    } catch (err) {
      console.error("[SocketService] emitAITrace error:", err);
    }
  }
}

let socketServiceInstance: SocketService | null = null;

export function getSocketService(): SocketService {
  if (!socketServiceInstance) {
    socketServiceInstance = new SocketService();
  }
  return socketServiceInstance;
}
