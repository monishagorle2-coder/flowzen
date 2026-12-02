import { UserRole } from "@prisma/client";

export interface SafeUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface JwtPayload {
  userId: string;
  role: UserRole;
  type: "access";
}

declare global {
  namespace Express {
    interface Request {
      user?: SafeUser;
    }
  }
}
