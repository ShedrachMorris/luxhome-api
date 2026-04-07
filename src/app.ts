import express, { Request, Response } from "express";
import http from "http";
import { Server as SocketServer } from "socket.io";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import { setupSocket } from "./socket/socketHandler";

import testRoute from "./routes/testRoute";
import authRoutes from "./routes/authRoutes";
import userRoutes from "./routes/userRoutes";
import propertyRoutes from "./routes/propertyRoutes";
import searchRoutes from "./routes/searchRoute";

import bookingRoutes from "./routes/bookingRoutes";
import conversationRoutes from "./routes/conversationRoutes";
import messageRoutes from "./routes/messageRoutes";
import reviewRoutes from "./routes/reviewRoutes";
import notificationRoutes from "./routes/notificationRoutes";

const app = express();
const server = http.createServer(app);

// Socket.io
const io = new SocketServer(server, {
	cors: {
		origin: env.CLIENT_ORIGIN === "*" ? "*" : env.CLIENT_ORIGIN.split(","),
		methods: ["GET", "POST"],
		credentials: true,
	},
	pingTimeout: 60_000,
	pingInterval: 25_000,
});

setupSocket(io);
app.set("io", io);

// security
app.use(helmet());
app.use(
	cors({
		origin: env.CLIENT_ORIGIN === "*" ? "*" : env.CLIENT_ORIGIN.split(","),
		credentials: true,
	}),
);
app.disable("x-powered-by");

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Request logging
app.use(requestLogger);

// Rate limiting
const globalLimiter = rateLimit({
	windowMs: env.RATE_LIMIT_WINDOW_MS,
	max: env.RATE_LIMIT_MAX,
	standardHeaders: true,
	legacyHeaders: false,
	message: {
		success: false,
		message: "Too many requests. Please try again later.",
	},
});

const messageLimiter = rateLimit({
	windowMs: 60_000,
	max: env.MESSAGE_RATE_LIMIT_MAX,
	message: {
		success: false,
		message: "Message rate limit exceeded. Slow down.",
	},
});

app.use("/api/", globalLimiter);

app.use(express.json());
app.use("/api/v1", testRoute);
app.use("/auth", authRoutes);
app.use("/users", userRoutes);
app.use("/properties", propertyRoutes);
app.use("/api", searchRoutes);
app.use("/api/v1/bookings", bookingRoutes);
app.use("/api/v1/conversations", conversationRoutes);
app.use(
	"/api/v1/conversations/:conversationId/messages",
	messageLimiter,
	messageRoutes,
);
app.use("/api/v1/messages", messageRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/notifications", notificationRoutes);

// Health check
app.get("/health", (_req: Request, res: Response) => {
	res.status(200).json({
		status: "ok",
		environment: env.NODE_ENV,
		uptime: Math.floor(process.uptime()),
		timestamp: new Date().toISOString(),
	});
});

// 404 handler
app.use((req: Request, res: Response) => {
	res.status(404).json({
		success: false,
		message: `Route ${req.method} ${req.path} not found.`,
	});
});

// Global error handler
app.use(errorHandler);

export default app;
