import { CollegeVerificationStatus, getPrismaClient } from "@campus-os/database";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireCollegeAdmin } from "../../middleware/auth.js";
import { AppError } from "../../middleware/errorHandler.js";

const reviewMembershipSchema = z
  .object({
    verificationStatus: z.enum([
      CollegeVerificationStatus.VERIFIED,
      CollegeVerificationStatus.REJECTED,
    ]),
  })
  .strict();

export const adminRouter: Router = Router();

adminRouter.get(
  "/colleges/:collegeId/memberships",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const prisma = getPrismaClient();

    const memberships = await prisma.collegeMembership.findMany({
      where: { collegeId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        collegeId: true,
        role: true,
        verificationStatus: true,
        verifiedAt: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            emailVerifiedAt: true,
            profile: {
              select: {
                fullName: true,
                username: true,
                course: true,
                branch: true,
                graduationYear: true,
              },
            },
          },
        },
      },
    });

    res.status(200).json({ memberships });
  },
);

adminRouter.patch(
  "/colleges/:collegeId/memberships/:membershipId",
  requireAuth,
  requireCollegeAdmin("collegeId"),
  async (req: Request, res: Response) => {
    const collegeId = typeof req.params.collegeId === "string" ? req.params.collegeId : "";
    const membershipId = typeof req.params.membershipId === "string" ? req.params.membershipId : "";
    const input = reviewMembershipSchema.parse(req.body);
    const prisma = getPrismaClient();

    const existing = await prisma.collegeMembership.findFirst({
      where: { id: membershipId, collegeId },
    });

    if (!existing) {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "College membership not found");
    }

    const updated = await prisma.collegeMembership.update({
      where: { id: existing.id },
      data: {
        verificationStatus: input.verificationStatus,
        verifiedAt:
          input.verificationStatus === CollegeVerificationStatus.VERIFIED ? new Date() : null,
      },
      select: {
        id: true,
        collegeId: true,
        role: true,
        verificationStatus: true,
        verifiedAt: true,
      },
    });

    res.status(200).json({ membership: updated });
  },
);
