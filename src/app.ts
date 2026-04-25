import express, { Request, Response } from "express";
import cors from "cors";
import authRoutes from "./routes/authRoutes";
import userRoutes from "./routes/userRoutes";
import propertyRoutes from "./routes/propertyRoutes";
import searchRoutes from "./routes/searchRoute";
import bookingRoutes from "./routes/bookingRoutes";
import paymentRoutes from "./routes/paymentRoutes";
import { handleWebhook } from "./controllers/paymentController";
import autocompleteRoutes from "./routes/autocompleteRoute";

import swaggerUi from "swagger-ui-express";
import swaggerSpec from "./config/swagger";

import adminUserRoutes from "./routes/adminUserRoutes";
import adminPropertyRoutes from "./routes/adminPropertyRoutes";
import adminMessageRoutes from "./routes/adminMessageRoutes";
import messageRoutes from "./routes/messageRoutes";

const app = express();

app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:3001",
      "https://luxhome-client.vercel.app",
      "https://luxhome.archsaintnexus.com",
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "x-requested-with",
      "Accept",
      "Origin",
    ],
  }),
);

app.post(
  "/payments/webhook",
  express.raw({ type: "application/json" }),
  handleWebhook as any,
);

app.use(express.json());

app.use("/api/admin/users", adminUserRoutes);
app.use("/api/admin/properties", adminPropertyRoutes);
app.use("/api/admin/messages", adminMessageRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api", searchRoutes);
app.use("/api", autocompleteRoutes);

app.use("/api/properties", propertyRoutes);

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

export default app;
