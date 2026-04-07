import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UserRole } from "../types";
import { ForbiddenError } from "../utils/errors";

const JWT_SECRET = process.env.JWT_SECRET as string;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}

interface AccessTokenPayload {
  id: string;
  role: UserRole;
  name: string;
}

export const protect = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({
      success: false,
      message: "You are not authorized to perform this action",
    });

    return;
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    res.status(401).json({
      success: false,
      message: "You are not authorized to perform this action",
    });

    return;
  }

  try {
    const decoded = jwt.verify(
      token,
      JWT_SECRET,
    ) as unknown as AccessTokenPayload;

    req.user = {
      id: decoded.id,
      role: decoded.role,
      name: decoded.name,
    };

    next();
  } catch (err: any) {
    console.error("[protect] Token verification failed:", err.message);

    const message =
      err.name === "TokenExpiredError" ? "Token has expired" : "Invalid token";

    res.status(401).json({
      success: false,
      message,
    });

    return;
  }
};

/**
 * Role-based access control middleware.
 * Usage: authorize(UserRole.ADMIN) or authorize(UserRole.ADMIN, UserRole.HOST)
 */
export const authorize =
  (...roles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || req.user.role === null || !roles.includes(req.user.role)) {
      return next(new ForbiddenError());
    }
    next();
  };
