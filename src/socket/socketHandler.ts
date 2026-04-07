import { Server as SocketServer, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { JwtPayload } from "../types";
import { logger } from "../utils/logger";

interface AuthenticatedSocket extends Socket {
	user: JwtPayload;
}

interface JoinConversationPayload {
	conversationId: string;
}

interface TypingPayload {
	conversationId: string;
}

export const setupSocket = (io: SocketServer): void => {
	// JWT Middleware
	io.use((socket, next) => {
		const token =
			(socket.handshake.auth as Record<string, string>)["token"] ??
			socket.handshake.headers["authorization"]?.split(" ")[1];

		if (!token) {
			return next(new Error("Authentication token required."));
		}

		try {
			const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
			(socket as AuthenticatedSocket).user = decoded;
			next();
		} catch {
			next(new Error("Invalid or expired token."));
		}
	});

	io.on("connection", (rawSocket) => {
		const socket = rawSocket as AuthenticatedSocket;
		const userId = socket.user.id;
		logger.info("Socket connected", { userId, socketId: socket.id });

		// Join personal room for private notifications
		void socket.join(`user:${userId}`);

		// Join conversation room
		socket.on(
			"join_conversation",
			({ conversationId }: JoinConversationPayload) => {
				if (!conversationId) return;
				void socket.join(`conversation:${conversationId}`);
				logger.debug("Socket joined conversation", { userId, conversationId });
			},
		);

		// Leave conversation room
		socket.on(
			"leave_conversation",
			({ conversationId }: JoinConversationPayload) => {
				if (!conversationId) return;
				void socket.leave(`conversation:${conversationId}`);
				logger.debug("Socket left conversation", { userId, conversationId });
			},
		);

		// Typing indicators
		socket.on("typing_start", ({ conversationId }: TypingPayload) => {
			socket.to(`conversation:${conversationId}`).emit("user_typing", {
				userId,
				conversationId,
				isTyping: true,
			});
		});

		socket.on("typing_stop", ({ conversationId }: TypingPayload) => {
			socket.to(`conversation:${conversationId}`).emit("user_typing", {
				userId,
				conversationId,
				isTyping: false,
			});
		});

		// Presence
		socket.broadcast.emit("user_online", { userId });

		socket.on("disconnect", (reason: string) => {
			logger.info("Socket disconnected", { userId, reason });
			socket.broadcast.emit("user_offline", { userId });
		});

		// Error handling
		socket.on("error", (err: Error) => {
			logger.error("Socket error", { userId, error: err.message });
		});
	});
};
