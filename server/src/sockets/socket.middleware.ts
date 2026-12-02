import { Socket } from "socket.io";
import { prisma } from "../config/prisma";
import { AUTH_COOKIE_NAME } from "../utils/cookie";
import { AuthService } from "../modules/auth/auth.service";
import {
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData,
} from "./events";

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function socketAuthMiddleware(
  socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>,
  next: (err?: Error) => void
): Promise<void> {
  try {
    const cookieHeader = socket.handshake.headers.cookie;
    const token = parseCookie(cookieHeader, AUTH_COOKIE_NAME);

    if (!token || typeof token !== "string") {
      return next(new Error("Authentication required. Please log in."));
    }

    const payload = AuthService.verifyToken(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      return next(new Error("User account no longer exists."));
    }

    socket.data.user = user;
    next();
  } catch (error: unknown) {
    const err = error as Error;
    return next(new Error(err.message || "Invalid or expired session. Please log in again."));
  }
}
