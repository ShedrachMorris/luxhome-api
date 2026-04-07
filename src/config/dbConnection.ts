// import mongoose from "mongoose";
// import dotenv from "dotenv";
// import { logger } from "../utils/logger";
// import { env } from "./env";
// dotenv.config();

// const MAX_RETRIES = 5;
// const RETRY_DELAY_MS = 5_000;

// export const connectDb = async (retries = MAX_RETRIES): Promise<void> => {
// 	const mongo_string: string =
// 		env.CONNECTION_STRING || "mongodb://localhost:27017/luxhome";
// 	try {
// 		const connect = await mongoose.connect(mongo_string,
// 		{
// 			serverSelectionTimeoutMS: 5_000,
// 			socketTimeoutMS: 45_000,
// 			maxPoolSize: 10,
// 			minPoolSize: 2,
// 		}
// 	);

// 		console.log(
// 			"Mongodb connected successfully",
// 			connect.connection.host,
// 			connect.connection.name,
// 		);

// 		logger.info("MongoDB connected", {
// 			uri: env.CONNECTION_STRING.replace(/\/\/.*@/, "//***@"),
// 		});
// 	} catch (error) {
// 		if (retries > 0) {
// 			logger.warn(
// 				`MongoDB connection failed. Retrying in ${RETRY_DELAY_MS / 1000}s…`,
// 				{
// 					retriesLeft: retries - 1,
// 					error: (error as Error).message,
// 				},
// 			);
// 			await new Promise((res) => setTimeout(res, RETRY_DELAY_MS));
// 			return connectDb(retries - 1);
// 		}

// 		logger.error("MongoDB connection failed after all retries. Exiting.", {
// 			error: (error as Error).message,
// 		});

// 		console.error("error connecting to mongodb");
// 		process.exit(1);
// 	}
// };

// mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
// mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
// mongoose.connection.on("error", (err: Error) =>
//   	logger.error("MongoDB error", { error: err.message }),
// );

import mongoose from "mongoose";
import { env } from "./env";
import { logger } from "../utils/logger";

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 5_000;

export const connectDb = async (retries = MAX_RETRIES): Promise<void> => {
	try {
		await mongoose.connect(env.CONNECTION_STRING, {
			serverSelectionTimeoutMS: 5_000,
			socketTimeoutMS: 45_000,
			maxPoolSize: 10,
			minPoolSize: 2,
		});

		logger.info("MongoDB connected", {
			uri: env.CONNECTION_STRING.replace(/\/\/.*@/, "//***@"),
		});
	} catch (error) {
		if (retries > 0) {
			logger.warn(
				`MongoDB connection failed. Retrying in ${RETRY_DELAY_MS / 1000}s…`,
				{
					retriesLeft: retries - 1,
					error: (error as Error).message,
				},
			);
			await new Promise((res) => setTimeout(res, RETRY_DELAY_MS));
			return connectDb(retries - 1);
		}

		logger.error("MongoDB connection failed after all retries. Exiting.", {
			error: (error as Error).message,
		});
		process.exit(1);
	}
};

mongoose.connection.on("disconnected", () =>
	logger.warn("MongoDB disconnected"),
);
mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
mongoose.connection.on("error", (err: Error) =>
	logger.error("MongoDB error", { error: err.message }),
);
