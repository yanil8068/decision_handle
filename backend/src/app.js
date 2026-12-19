import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import decisionRoutes from "./routes/decision.routes.js";
import healthRoutes from "./routes/health.routes.js";
import mockWebhookRoutes from "./routes/mockWebhook.routes.js";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim().replace(/\/+$/, "")),
    })
  );
  app.use(express.json({ limit: "256kb" }));
  app.use(requestLogger);

  app.use("/api", healthRoutes);
  app.use("/api", decisionRoutes);
  app.use("/api", mockWebhookRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
