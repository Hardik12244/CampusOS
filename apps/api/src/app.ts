import path from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { csrfProtection } from "./middleware/csrf.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { apiRouter } from "./routes/index.js";
import { LOCAL_UPLOADS_ROOT } from "./services/storage/localStorage.adapter.js";

export function createApp(): Express {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin: env.allowedOrigins,
      credentials: true,
      allowedHeaders: ["Content-Type", "X-CampusOS-Request", "X-CampusOS-College-Id"],
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(requestLogger);

  if (env.storageProvider === "local") {
    app.use(
      "/uploads/avatars",
      express.static(path.join(LOCAL_UPLOADS_ROOT, "avatars"), {
        fallthrough: true,
        index: false,
        setHeaders: (res) => {
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Cache-Control", "public, max-age=86400");
        },
      }),
    );
    app.use(
      "/uploads/upi-qrs",
      express.static(path.join(LOCAL_UPLOADS_ROOT, "upi-qrs"), {
        fallthrough: true,
        index: false,
        setHeaders: (res) => {
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Cache-Control", "private, max-age=300");
        },
      }),
    );
  }

  app.use("/api", csrfProtection, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
