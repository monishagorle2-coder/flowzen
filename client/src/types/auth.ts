export type UserRole = "USER" | "ADMIN";

export interface SafeUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  success: boolean;
  data: {
    user: SafeUser;
  };
}
