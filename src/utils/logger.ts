import winston from "winston";
import DailyRotateFile from "winston-daily-rotate-file";
import { env } from "../config/env";

const { combine, timestamp, errors, json, colorize, simple } = winston.format;

const fileTransport = new DailyRotateFile({
	dirname: env.LOG_DIR,
	filename: "app-%DATE%.log",
	datePattern: "YYYY-MM-DD",
	zippedArchive: true,
	maxSize: "20m",
	maxFiles: "30d",
	level: "info",
	format: combine(timestamp(), errors({ stack: true }), json()),
});

const errorFileTransport = new DailyRotateFile({
	dirname: env.LOG_DIR,
	filename: "error-%DATE%.log",
	datePattern: "YYYY-MM-DD",
	zippedArchive: true,
	maxSize: "20m",
	maxFiles: "30d",
	level: "error",
	format: combine(timestamp(), errors({ stack: true }), json()),
});

const consoleTransport = new winston.transports.Console({
	level: env.NODE_ENV === "production" ? "warn" : "debug",
	format:
		env.NODE_ENV === "production"
			? combine(timestamp(), json())
			: combine(colorize(), simple()),
});

export const logger = winston.createLogger({
	level: env.LOG_LEVEL,
	defaultMeta: { service: "messaging-system" },
	transports: [consoleTransport, fileTransport, errorFileTransport],
	exceptionHandlers: [
		new DailyRotateFile({
			dirname: env.LOG_DIR,
			filename: "exceptions-%DATE%.log",
			datePattern: "YYYY-MM-DD",
		}),
	],
	rejectionHandlers: [
		new DailyRotateFile({
			dirname: env.LOG_DIR,
			filename: "rejections-%DATE%.log",
			datePattern: "YYYY-MM-DD",
		}),
	],
});
