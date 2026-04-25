import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET as string;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}

interface AccessTokenPayload {
  id: string;
  role: "renter" | "host" | "admin";
}

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: "renter" | "host" | "admin";
  };
}

export const protect = (req: Request, res: Response, next: NextFunction) => {
  let token: string | undefined;

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  } else if (req.query.token) {
    token = req.query.token as string;
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "You are not authorized to perform this action",
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      JWT_SECRET,
    ) as unknown as AccessTokenPayload;

    req.user = {
      id: decoded.id,
      role: decoded.role,
    };

    next();
  } catch (err: any) {
    console.error("[protect] Token verification failed:", err.message);

    const message =
      err.name === "TokenExpiredError" ? "Token has expired" : "Invalid token";

    return res.status(401).json({
      success: false,
      message,
    });
  }
};

export const adminOnly = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied. Admin privileges required.",
    });
  }
  next();
};
