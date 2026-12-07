import { AssignmentCategory, AssignmentRequestStatus } from "@campus-os/database";
import { z } from "zod";

export const ASSIGNMENT_CATEGORY_VALUES = [
  AssignmentCategory.HANDWRITTEN_ASSIGNMENTS,
  AssignmentCategory.ASSIGNMENT_WRITING_FORMATTING,
  AssignmentCategory.PRACTICAL_FILES,
  AssignmentCategory.PROJECT_DOCUMENTATION,
  AssignmentCategory.PRESENTATIONS_PPTS,
  AssignmentCategory.NOTES_PREPARATION,
  AssignmentCategory.TUTORING_SUBJECT_ASSISTANCE,
  AssignmentCategory.OTHER,
] as const;

export const ASSIGNMENT_SORT_OPTIONS = [
  "newest",
  "oldest",
  "budget_asc",
  "budget_desc",
  "deadline_asc",
] as const;

export type AssignmentSortOption = (typeof ASSIGNMENT_SORT_OPTIONS)[number];

export const ASSIGNMENT_DEADLINE_FILTERS = ["all", "24h", "7d", "30d"] as const;
export type AssignmentDeadlineFilter = (typeof ASSIGNMENT_DEADLINE_FILTERS)[number];

const booleanFromInput = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0" || normalized === "") return false;
  }
  return value;
}, z.boolean());

const stringArrayFromInput = z.preprocess(
  (value): unknown => {
    if (value === undefined || value === null || value === "") return undefined;
    if (Array.isArray(value)) return value as unknown[];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed: unknown = JSON.parse(trimmed);
          return Array.isArray(parsed) ? (parsed as unknown[]) : [trimmed];
        } catch {
          return [trimmed];
        }
      }
      return [trimmed];
    }
    return value;
  },
  z.array(z.string().trim().min(1)).max(20),
);

const futureDeadlineSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Please provide a valid deadline date and time",
  })
  .transform((value) => new Date(value))
  .refine((date) => date.getTime() > Date.now(), {
    message: "Deadline must be in the future",
  });

const optionalInstructionsSchema = z
  .string()
  .trim()
  .max(1500, "Additional instructions must be at most 1500 characters")
  .nullable()
  .optional()
  .transform((value) => (value === "" ? null : value));

export const createAssignmentSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(5, "Title must be at least 5 characters")
      .max(120, "Title must be at most 120 characters"),
    description: z
      .string()
      .trim()
      .min(20, "Description must be at least 20 characters")
      .max(4000, "Description must be at most 4000 characters"),
    additionalInstructions: optionalInstructionsSchema,
    category: z.enum(ASSIGNMENT_CATEGORY_VALUES),
    budgetPaise: z.coerce
      .number()
      .int("Budget must be an integer amount in paise")
      .min(100, "Budget must be at least ₹1")
      .max(100_000_000, "Budget cannot exceed ₹10,00,000"),
    isBudgetFlexible: booleanFromInput.optional().default(false),
    deadline: futureDeadlineSchema,
  })
  .strict();

export const updateAssignmentSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(5, "Title must be at least 5 characters")
      .max(120, "Title must be at most 120 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .min(20, "Description must be at least 20 characters")
      .max(4000, "Description must be at most 4000 characters")
      .optional(),
    additionalInstructions: optionalInstructionsSchema,
    category: z.enum(ASSIGNMENT_CATEGORY_VALUES).optional(),
    budgetPaise: z.coerce
      .number()
      .int("Budget must be an integer amount in paise")
      .min(100, "Budget must be at least ₹1")
      .max(100_000_000, "Budget cannot exceed ₹10,00,000")
      .optional(),
    isBudgetFlexible: booleanFromInput.optional(),
    deadline: futureDeadlineSchema.optional(),
    status: z
      .enum([
        AssignmentRequestStatus.OPEN,
        AssignmentRequestStatus.CLOSED,
        AssignmentRequestStatus.CANCELLED,
      ])
      .optional(),
    removeAttachmentIds: stringArrayFromInput.optional(),
  })
  .strict();

export const updateAssignmentBudgetSchema = z
  .object({
    budgetPaise: z.coerce
      .number()
      .int("Budget must be an integer amount in paise")
      .min(100, "Budget must be at least ₹1")
      .max(100_000_000, "Budget cannot exceed ₹10,00,000"),
    isBudgetFlexible: booleanFromInput.optional(),
    reason: z
      .string()
      .trim()
      .max(250, "Reason must be at most 250 characters")
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
  })
  .strict();

export const browseAssignmentsQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    category: z.enum(ASSIGNMENT_CATEGORY_VALUES).optional(),
    minBudgetPaise: z.coerce.number().int().min(0).optional(),
    maxBudgetPaise: z.coerce.number().int().min(0).optional(),
    deadlineFilter: z.enum(ASSIGNMENT_DEADLINE_FILTERS).default("all"),
    deadlineBefore: z
      .string()
      .trim()
      .refine((value) => !Number.isNaN(Date.parse(value)), {
        message: "Invalid deadlineBefore date",
      })
      .transform((value) => new Date(value))
      .optional(),
    status: z
      .enum([
        AssignmentRequestStatus.OPEN,
        AssignmentRequestStatus.AWARDED,
        AssignmentRequestStatus.CLOSED,
        AssignmentRequestStatus.CANCELLED,
      ])
      .default(AssignmentRequestStatus.OPEN),
    sort: z.enum(ASSIGNMENT_SORT_OPTIONS).default("newest"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .superRefine((data, ctx) => {
    if (
      data.minBudgetPaise !== undefined &&
      data.maxBudgetPaise !== undefined &&
      data.minBudgetPaise > data.maxBudgetPaise
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["minBudgetPaise"],
        message: "Minimum budget cannot exceed maximum budget",
      });
    }
  });

export const myAssignmentsQuerySchema = z.object({
  status: z
    .enum([
      "ALL",
      AssignmentRequestStatus.OPEN,
      AssignmentRequestStatus.AWARDED,
      AssignmentRequestStatus.CLOSED,
      AssignmentRequestStatus.CANCELLED,
    ])
    .default("ALL"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;
export type UpdateAssignmentBudgetInput = z.infer<typeof updateAssignmentBudgetSchema>;
export type BrowseAssignmentsQuery = z.infer<typeof browseAssignmentsQuerySchema>;
export type MyAssignmentsQuery = z.infer<typeof myAssignmentsQuerySchema>;
