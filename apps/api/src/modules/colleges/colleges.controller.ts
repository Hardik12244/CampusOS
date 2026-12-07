import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import {
  listCollegesQuerySchema,
  reportMembershipSchema,
  selectCollegeSchema,
} from "./colleges.schemas.js";
import {
  changeSelectedCollege,
  getCollegeBySlug,
  getCollegeVerificationOptions,
  getUserCollegeMemberships,
  listActiveColleges,
  reportIncorrectCollegeMembership,
  selectCollegeMembership,
} from "./colleges.service.js";

export async function listCollegesController(req: Request, res: Response): Promise<void> {
  const query = listCollegesQuerySchema.parse(req.query);
  const result = await listActiveColleges({
    search: query.search ?? query.q,
    page: query.page,
    limit: query.limit,
  });
  res.status(200).json(result);
}

export async function getCollegeController(req: Request, res: Response): Promise<void> {
  const slug = typeof req.params.slug === "string" ? req.params.slug : "";
  if (!slug) {
    throw new AppError(400, "INVALID_SLUG", "College slug is required");
  }
  const college = await getCollegeBySlug(slug);
  res.status(200).json({ college });
}

export async function getVerificationOptionsController(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  if (!id) {
    throw new AppError(400, "INVALID_COLLEGE_ID", "College identifier is required");
  }
  const result = await getCollegeVerificationOptions(id);
  res.status(200).json(result);
}

export async function myMembershipsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  const memberships = await getUserCollegeMemberships(req.auth.user.id);
  res.status(200).json({ memberships });
}

export async function selectCollegeController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const input = selectCollegeSchema.parse(req.body);
  const membership = await selectCollegeMembership({
    userId: req.auth.user.id,
    userEmail: req.auth.user.email,
    emailVerifiedAt: req.auth.user.emailVerifiedAt,
    collegeId: input.collegeId,
  });

  res.status(200).json({ membership });
}

export async function changeCollegeController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const input = selectCollegeSchema.parse(req.body);
  const membership = await changeSelectedCollege({
    userId: req.auth.user.id,
    userEmail: req.auth.user.email,
    emailVerifiedAt: req.auth.user.emailVerifiedAt,
    collegeId: input.collegeId,
  });

  res.status(200).json({ membership });
}

export async function reportMembershipController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const input = reportMembershipSchema.parse(req.body);
  const report = await reportIncorrectCollegeMembership({
    reporterUserId: req.auth.user.id,
    reportedUserId: input.reportedUserId,
    collegeId: input.collegeId,
    reason: input.reason,
  });

  res.status(201).json({ report });
}
