import { Request, Response, NextFunction } from "express";
import { Error as MongooseError } from "mongoose";
import { MongoServerError } from "mongodb";
import { AppError, ValidationError, ConflictError } from "../utils/errors";
import { logger } from "../utils/logger";
import { env } from "../config/env";

interface ErrorResponse {
	success: false;
	message: string;
	code?: string | undefined;
	errors?: Array<{ field: string; message: string; }> | undefined;
	stack?: string | undefined;
}

export const errorHandler = (
	err: Error,
	req: Request,
	res: Response,
	_next: NextFunction,
): void => {
	let error = err;

	// Mongoose validation errors
	if (err instanceof MongooseError.ValidationError) {
		const errors = Object.values(err.errors).map((e) => ({
			field: e.path,
			message: e.message,
		}));
		error = new ValidationError("Mongoose validation failed.");
		(error as ValidationError & { errors?: unknown }).errors = errors;
	}

	// Mongoose CastError (invalid ObjectId)
	if (err instanceof MongooseError.CastError) {
		error = new AppError(`Invalid value for field '${err.path}'.`, 400, {
			code: "CAST_ERROR",
		});
	}

	// MongoDB duplicate key
	if (err instanceof MongoServerError && err.code === 11000) {
		const field = Object.keys(err.keyValue ?? {}).join(", ");
		error = new ConflictError(`Duplicate value for field(s): ${field}.`);
	}

	const appError =
		error instanceof AppError
			? error
			: new AppError(error.message || "Internal server error.", 500, {
					isOperational: false,
				});

	// Non-operational errors are unexpected — log with full stack
	if (!appError.isOperational) {
		logger.error("Unexpected error", {
			message: appError.message,
			stack: appError.stack,
			path: req.path,
			method: req.method,
		});
	} else {
		logger.warn("Operational error", {
			message: appError.message,
			code: appError.code,
			statusCode: appError.statusCode,
			path: req.path,
		});
	}

	const body: ErrorResponse = {
		success: false,
		message: appError.isOperational
			? appError.message
			: "An unexpected error occurred.",
		code: appError.code,
	};

	if (env.NODE_ENV === "development") {
		body.stack = appError.stack;
	}

	res.status(appError.statusCode).json(body);
};

/**
 * Wraps async route handlers to forward errors to the global error handler.
 */
export const asyncHandler =
	<T extends Request = Request>(
		fn: (req: T, res: Response, next: NextFunction) => Promise<void>,
	) =>
	(req: T, res: Response, next: NextFunction): void => {
		Promise.resolve(fn(req, res, next)).catch(next);
	};
