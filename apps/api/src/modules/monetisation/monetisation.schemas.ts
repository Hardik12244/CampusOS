import { z } from "zod";

export const adminUpdateMonetisationConfigSchema = z
  .object({
    launchModeEnabled: z.boolean().optional(),
    clientRequestFeePaise: z
      .union([
        z.coerce
          .number()
          .int("Proposed fee must be an integer in paise")
          .min(0, "Fee cannot be negative")
          .max(50_000, "Fee cannot exceed ₹500"),
        z.null(),
      ])
      .optional(),
    makerWeeklyPricePaise: z
      .union([
        z.coerce
          .number()
          .int("Weekly membership price must be an integer in paise")
          .min(100, "Weekly membership price must be at least ₹1 (100 paise)")
          .max(500_000, "Weekly membership price cannot exceed ₹5,000"),
        z.null(),
      ])
      .optional(),
    notes: z.string().trim().max(500, "Notes cannot exceed 500 characters").nullable().optional(),
  })
  .strict();

export const adminUpdatePlanSchema = z
  .object({
    pricePaise: z.union([z.coerce.number().int().min(0).max(500_000), z.null()]).optional(),
    isAvailableForPurchase: z.boolean().optional(),
    isActive: z.boolean().optional(),
    description: z.string().trim().min(10).max(500).optional(),
  })
  .strict();

export const subscribePlanSchema = z
  .object({
    planId: z.string().trim().min(1, "Plan ID is required"),
    renewalEnabled: z.boolean().optional(),
  })
  .strict();

export const toggleRenewalSchema = z
  .object({
    subscriptionId: z.string().trim().min(1),
    renewalEnabled: z.boolean(),
  })
  .strict();

export type AdminUpdateMonetisationConfigInput = z.infer<
  typeof adminUpdateMonetisationConfigSchema
>;
export type AdminUpdatePlanInput = z.infer<typeof adminUpdatePlanSchema>;
export type SubscribePlanInput = z.infer<typeof subscribePlanSchema>;
export type ToggleRenewalInput = z.infer<typeof toggleRenewalSchema>;
