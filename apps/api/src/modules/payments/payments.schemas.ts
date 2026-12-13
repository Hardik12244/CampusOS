import { z } from "zod";

export const jobIdParamSchema = z.object({
  jobId: z.string().trim().min(1, "Job identifier is required"),
});

export const orderIdParamSchema = z.object({
  orderId: z.string().trim().min(1, "Order identifier is required"),
});

export const refundParamsSchema = z.object({
  orderId: z.string().trim().min(1, "Order identifier is required"),
  refundId: z.string().trim().min(1, "Refund identifier is required"),
});

export const upsertVendorAccountSchema = z
  .object({
    accountType: z.enum(["UPI", "BANK"]),
    accountHolderName: z
      .string()
      .trim()
      .min(2, "Account holder name must be at least 2 characters")
      .max(100, "Account holder name cannot exceed 100 characters"),
    phone: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"),
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Enter a valid 10-character PAN (e.g., ABCDE1234F)")
      .optional(),
    upiVpa: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9._-]{2,}@[a-z0-9.-]{2,}$/, "Enter a valid UPI VPA (e.g., testsuccess@gocash)")
      .optional(),
    bankAccountNumber: z
      .string()
      .trim()
      .regex(/^\d{9,18}$/, "Bank account number must be 9 to 18 digits")
      .optional(),
    bankIfsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter a valid 11-character IFSC code (e.g., HDFC0000001)")
      .optional(),
    scheduleOption: z.coerce.number().int().min(1).max(10).default(1),
    mockVendorOutcome: z.enum(["ACTIVE", "PENDING", "ACTION_REQUIRED", "REJECTED"]).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.accountType === "UPI" && !data.upiVpa) {
      ctx.addIssue({
        code: "custom",
        path: ["upiVpa"],
        message: "UPI VPA is required for UPI payout accounts",
      });
    }
    if (data.accountType === "BANK") {
      if (!data.bankAccountNumber) {
        ctx.addIssue({
          code: "custom",
          path: ["bankAccountNumber"],
          message: "Bank account number is required for bank payout accounts",
        });
      }
      if (!data.bankIfsc) {
        ctx.addIssue({
          code: "custom",
          path: ["bankIfsc"],
          message: "IFSC code is required for bank payout accounts",
        });
      }
    }
  });

export const createJobOrderSchema = z.object({
  customerPhone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number")
    .optional(),
  splitAtOrderCreation: z.boolean().optional().default(false),
});

export const simulateSettlementSchema = z.object({
  status: z.enum(["INITIATED", "SUCCESS", "FAILED"]),
});

export const createRefundSchema = z.object({
  amountPaise: z.coerce.number().int().positive("Refund amount must be positive").optional(),
  reason: z
    .string()
    .trim()
    .min(4, "Provide at least 4 characters explaining the refund reason")
    .max(300, "Refund reason cannot exceed 300 characters"),
  sandboxSimulationStatus: z.enum(["SUCCESS", "FAILED", "PENDING", "ACTIVE"]).optional(),
});

export const mockOrderSimulationSchema = z.object({
  action: z.enum([
    "PAYMENT_PENDING",
    "PAYMENT_SUCCESS",
    "PAYMENT_FAILED",
    "SETTLEMENT_INITIATED",
    "SETTLEMENT_SUCCESS",
    "SETTLEMENT_FAILED",
    "REFUND_INITIATED",
    "REFUND_SUCCESS",
    "REFUND_FAILED",
  ]),
  reason: z.string().trim().max(300).optional(),
  refundId: z.string().trim().max(100).optional(),
  amountPaise: z.coerce.number().int().positive().optional(),
});

export const mockVendorSimulationSchema = z.object({
  status: z.enum(["ACTIVE", "PENDING", "ACTION_REQUIRED", "BLOCKED"]),
  failureReason: z.string().trim().max(300).optional(),
});

export type UpsertVendorAccountInput = z.infer<typeof upsertVendorAccountSchema>;
export type CreateJobOrderInput = z.infer<typeof createJobOrderSchema>;
export type SimulateSettlementInput = z.infer<typeof simulateSettlementSchema>;
export type CreateRefundInput = z.infer<typeof createRefundSchema>;
export type MockOrderSimulationInput = z.infer<typeof mockOrderSimulationSchema>;
export type MockVendorSimulationInput = z.infer<typeof mockVendorSimulationSchema>;
