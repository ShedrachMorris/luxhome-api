import { UserRole } from ".";

declare module "express-serve-static-core" {
  interface Request {
    user: {
      id: string;
      name: string;
      role: UserRole | nnull;
      type?: "onboarding";
    }
  }
}
