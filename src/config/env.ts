import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
	PORT: z.coerce.number().int().positive().default(1500),
	CONNECTION_STRING: z
		.url("CONNECTION_STRING must be a valid MongoDB connection string"),
	JWT_SECRET: z
		.string()
		.min(
			20,
			"JWT_SECRET must be at least 20 characters for production security",
		),
	JWT_EXPIRES_IN: z.string().default("7d"),
	CLIENT_ORIGIN: z.string().default("*"),
	RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
	RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
	MESSAGE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
	MODERATOR_IDS: z
		.string()
		.default("")
		.transform((val) => val.split(",").filter(Boolean)),
	LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
	LOG_DIR: z.string().default("logs"),
	RESEND_API_KEY: z.string().default(""),
	CLOUDINARY_CLOUD_NAME: z.string().default(""),
	CLOUDINARY_API_KEY: z.coerce.number().default(0),
	CLOUDINARY_API_SECRET: z.string().default(""),
	MAPBOX_ACCESS_TOKEN: z.string().default(""),
	MAILTRAP_HOST: z.string().default("sandbox.smtp.mailtrap.io"),
	MAILTRAP_PORT: z.coerce.number().default(2525),
	MAILTRAP_USER: z.string().default(""),
	MAILTRAP_PASS: z.string().default(""),
	EMAIL_FROM: z.string().default("LuxHomes <badmususman50@gmail.com>"),
});

export type Env = z.infer<typeof envSchema>;

const parseResult = envSchema.safeParse(process.env);

if (!parseResult.success) {
	console.error("Invalid environment configuration:");
	parseResult.error.issues.forEach((e) => {
		console.error(`${e.path.join(".")}: ${e.message}`);
	});
	process.exit(1);
}

export const env: Readonly<Env> = Object.freeze(parseResult.data);
