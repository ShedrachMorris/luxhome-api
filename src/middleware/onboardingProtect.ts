import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET as string;

if (!JWT_SECRET) throw new Error("JWT_SECRET is required");

export const onboardingProtect = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({
      success: false,
      message: "You are not authorized to perform this action ",
    });
    return;
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    res.status(401).json({
      success: false,
      message: "You are not authorized to perform this action ",
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as unknown as {
      id: string;
      type: "onboarding";
    };

    if (decoded.type !== "onboarding") {
      res.status(403).json({
        success: false,
        message: "Wrong token type – this endpoint requires onboarding token",
      });
      return;
    }

    req.user = { id: decoded.id, name: "", type: "onboarding", role: null };

    next();
  } catch (err) {
    const msg =
      (err as Error).name === "TokenExpiredError"
        ? "Onboarding token expired"
        : "Invalid onboarding token";

    res.status(401).json({ success: false, message: msg });
  }
};
