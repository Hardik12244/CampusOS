import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { logger } from "../utils/logger.js";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isMalformedJsonError(err: unknown): err is SyntaxError & { status: number } {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    typeof (err as { status?: unknown }).status === "number" &&
    (err as { status: number }).status === 400
  );
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (isMalformedJsonError(err)) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body",
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof MulterError) {
    let code = "UPLOAD_ERROR";
    let message = err.message;
    if (err.code === "LIMIT_FILE_SIZE") {
      code = "FILE_TOO_LARGE";
      message = "Uploaded file exceeds the maximum allowed size";
    } else if (err.code === "LIMIT_FILE_COUNT") {
      code = "TOO_MANY_FILES";
      message = "Too many files attached to this request";
    }
    res.status(400).json({
      error: {
        code,
        message,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  logger.error("Unhandled request error", {
    method: req.method,
    path: req.originalUrl,
    message: err instanceof Error ? err.message : "Unknown error",
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected internal error occurred",
    },
  });
}
