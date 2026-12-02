import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Protects cookie-authenticated state-changing endpoints against CSRF.
 * Requires matching Origin (when supplied), rejects cross-site Sec-Fetch-Site,
 * and requires a custom non-simple request header (`X-CampusOS-Request: 1`).
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const secFetchSite = req.get("sec-fetch-site");
  if (secFetchSite && secFetchSite.toLowerCase() === "cross-site") {
    throw new AppError(403, "CSRF_FORBIDDEN", "Cross-site state-changing requests are not allowed");
  }

  const origin = req.get("origin");
  if (origin && !env.allowedOrigins.includes(origin)) {
    throw new AppError(403, "CSRF_ORIGIN_DENIED", "Request origin is not allowed");
  }

  const customHeader = req.get("x-campusos-request");
  if (customHeader !== "1") {
    throw new AppError(403, "CSRF_HEADER_REQUIRED", "Missing required CSRF request header");
  }

  next();
}
