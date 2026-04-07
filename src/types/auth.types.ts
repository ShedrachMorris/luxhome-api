import { Request } from "express";
import { UserRole } from ".";

export interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    name: string;
    role: UserRole;
    type?: "onboarding";
  };
}
