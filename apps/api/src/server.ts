import http from "node:http";
import { checkDatabaseConnection, disconnectDatabase } from "@campus-os/database";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { dispatchUpcomingDeadlineReminders } from "./modules/notifications/notifications.service.js";
import { closeSocketServer, initSocketServer } from "./realtime/socket.js";
import { logger } from "./utils/logger.js";

const app = createApp();
const server = http.createServer(app);
initSocketServer(server);

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  if (deadlineReminderTimer) {
    clearInterval(deadlineReminderTimer);
    deadlineReminderTimer = null;
  }

  const forceExitTimer = setTimeout(() => {
    logger.error("Graceful shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await closeSocketServer();

    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });

    await disconnectDatabase();
    logger.info("HTTP server and database connections closed cleanly.");
    process.exit(0);
  } catch (error) {
    logger.error("Error during graceful shutdown", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    process.exit(1);
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", {
    message: reason instanceof Error ? reason.message : String(reason),
  });
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", { message: error.message });
  void shutdown("uncaughtException");
});

let deadlineReminderTimer: NodeJS.Timeout | null = null;

server.listen(env.port, () => {
  logger.info("CampusOS API server listening", {
    port: env.port,
    environment: env.nodeEnv,
    paymentMode: env.paymentMode,
  });

  if (env.nodeEnv !== "test") {
    void checkDatabaseConnection().catch((error) => {
      logger.warn("Initial database warmup failed", {
        message: error instanceof Error ? error.message : "Unknown database error",
      });
    });

    deadlineReminderTimer = setInterval(
      () => {
        void dispatchUpcomingDeadlineReminders(24).catch((error) => {
          logger.warn("Deadline reminder sweep failed", {
            message: error instanceof Error ? error.message : "Unknown error",
          });
        });
      },
      15 * 60 * 1000,
    );
    deadlineReminderTimer.unref();
  }
});
