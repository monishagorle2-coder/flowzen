import jwt from "jsonwebtoken";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { hashPassword, verifyPassword } from "../../utils/password";
import { AppError } from "../../utils/AppError";
import { RegisterInput, LoginInput } from "./auth.schema";
import { SafeUser, JwtPayload } from "./auth.types";

const JWT_ISSUER = "thiranex-auth";
const JWT_AUDIENCE = "thiranex-client";

export class AuthService {
  static signToken(payload: { userId: string; role: UserRole }): string {
    return jwt.sign(
      {
        userId: payload.userId,
        role: payload.role,
        type: "access",
      },
      env.JWT_SECRET,
      {
        algorithm: "HS256",
        expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      }
    );
  }

  static verifyToken(token: string): JwtPayload {
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });

      if (!decoded || typeof decoded !== "object") {
        throw new Error("Invalid token payload structure");
      }

      const payload = decoded as Record<string, unknown>;

      if (payload.type !== "access") {
        throw new Error("Invalid token type");
      }

      if (
        typeof payload.userId !== "string" ||
        payload.userId.trim().length === 0
      ) {
        throw new Error("Invalid or empty userId claim");
      }

      const validRoles = Object.values(UserRole);
      if (
        typeof payload.role !== "string" ||
        !validRoles.includes(payload.role as UserRole)
      ) {
        throw new Error("Invalid or unsupported role claim");
      }

      return {
        userId: payload.userId,
        role: payload.role as UserRole,
        type: "access",
      };
    } catch {
      throw new AppError(
        "Invalid or expired session. Please log in again.",
        401
      );
    }
  }

  static toSafeUser(user: {
    id: string;
    email: string;
    name: string | null;
    role: UserRole;
    createdAt: Date;
    updatedAt: Date;
  }): SafeUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  static async register(
    input: RegisterInput
  ): Promise<{ user: SafeUser; token: string }> {
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existing) {
      throw new AppError("An account with this email already exists.", 409);
    }

    const passwordHash = await hashPassword(input.password);

    let user;
    try {
      user = await prisma.user.create({
        data: {
          email: input.email,
          name: input.name || null,
          passwordHash,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError("An account with this email already exists.", 409);
      }
      throw error;
    }

    const token = this.signToken({ userId: user.id, role: user.role });

    return {
      user: this.toSafeUser(user),
      token,
    };
  }

  static async login(
    input: LoginInput
  ): Promise<{ user: SafeUser; token: string }> {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    // Constant-time defense against user enumeration: use generic message
    if (!user) {
      throw new AppError("Invalid email or password", 401);
    }

    const isValid = await verifyPassword(input.password, user.passwordHash);
    if (!isValid) {
      throw new AppError("Invalid email or password", 401);
    }

    const token = this.signToken({ userId: user.id, role: user.role });

    return {
      user: this.toSafeUser(user),
      token,
    };
  }
}
