import { z } from "zod";
import { usernameSchema } from "../auth/auth.schemas.js";

function normalizeTagList(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

const tagArraySchema = z
  .array(z.string().trim().min(1).max(40))
  .max(20, "You can add at most 20 items")
  .transform(normalizeTagList);

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(80, "Full name must be at most 80 characters")
      .optional(),
    username: usernameSchema.optional(),
    bio: z
      .string()
      .trim()
      .max(500, "Bio must be at most 500 characters")
      .nullable()
      .optional()
      .transform((value) => (value === "" ? null : value)),
    course: z
      .string()
      .trim()
      .max(80, "Course must be at most 80 characters")
      .nullable()
      .optional()
      .transform((value) => (value === "" ? null : value)),
    branch: z
      .string()
      .trim()
      .max(80, "Branch must be at most 80 characters")
      .nullable()
      .optional()
      .transform((value) => (value === "" ? null : value)),
    graduationYear: z
      .union([
        z.coerce
          .number()
          .int()
          .min(2000, "Graduation year must be 2000 or later")
          .max(2040, "Graduation year must be 2040 or earlier"),
        z.null(),
      ])
      .optional(),
    skills: tagArraySchema.optional(),
    interests: tagArraySchema.optional(),
    completeOnboarding: z.boolean().optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
