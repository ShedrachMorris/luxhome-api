export class AppError extends Error {
	public readonly statusCode: number;
	public readonly isOperational: boolean;
	public readonly code?: string | undefined;

	constructor(
		message: string,
		statusCode = 500,
		options: { code?: string; isOperational?: boolean } = {},
	) {
		super(message);
		this.name = this.constructor.name;
		this.statusCode = statusCode;
		this.isOperational = options.isOperational ?? true;
		this.code = options.code;
		Error.captureStackTrace(this, this.constructor);
	}
}

export class NotFoundError extends AppError {
	constructor(resource = "Resource") {
		super(`${resource} not found.`, 404, { code: "NOT_FOUND" });
	}
}

export class UnauthorizedError extends AppError {
	constructor(message = "Authentication required.") {
		super(message, 401, { code: "UNAUTHORIZED" });
	}
}

export class ForbiddenError extends AppError {
	constructor(message = "You do not have permission to perform this action.") {
		super(message, 403, { code: "FORBIDDEN" });
	}
}

export class ValidationError extends AppError {
	constructor(message = "Validation failed.") {
		super(message, 422, { code: "VALIDATION_ERROR" });
	}
}

export class ConflictError extends AppError {
	constructor(message = "Resource already exists.") {
		super(message, 409, { code: "CONFLICT" });
	}
}

export class RateLimitError extends AppError {
	constructor(message = "Too many requests. Please try again later.") {
		super(message, 429, { code: "RATE_LIMIT" });
	}
}
