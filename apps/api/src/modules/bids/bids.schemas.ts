import { BidStatus } from "@campus-os/database";
import { z } from "zod";

export const BID_SORT_OPTIONS = ["price_asc", "price_desc", "newest", "oldest"] as const;
export type BidSortOption = (typeof BID_SORT_OPTIONS)[number];

export const createBidSchema = z
  .object({
    proposedPricePaise: z.coerce
      .number()
      .int("Proposed price must be an integer amount in paise")
      .min(100, "Proposed price must be at least ₹1")
      .max(100_000_000, "Proposed price cannot exceed ₹10,00,000"),
    message: z
      .string()
      .trim()
      .min(10, "Proposal message must be at least 10 characters")
      .max(2000, "Proposal message must be at most 2000 characters"),
  })
  .strict();

export const updateBidSchema = z
  .object({
    proposedPricePaise: z.coerce
      .number()
      .int("Proposed price must be an integer amount in paise")
      .min(100, "Proposed price must be at least ₹1")
      .max(100_000_000, "Proposed price cannot exceed ₹10,00,000")
      .optional(),
    message: z
      .string()
      .trim()
      .min(10, "Proposal message must be at least 10 characters")
      .max(2000, "Proposal message must be at most 2000 characters")
      .optional(),
  })
  .strict()
  .refine((data) => data.proposedPricePaise !== undefined || data.message !== undefined, {
    message: "Provide at least proposedPricePaise or message to update",
  });

export const listRequestBidsQuerySchema = z.object({
  status: z
    .enum(["ALL", BidStatus.PENDING, BidStatus.ACCEPTED, BidStatus.REJECTED, BidStatus.WITHDRAWN])
    .default("ALL"),
  sort: z.enum(BID_SORT_OPTIONS).default("price_asc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const biddingInsightsQuerySchema = z.object({
  sort: z.enum(BID_SORT_OPTIONS).default("price_asc"),
});

export const myBidsQuerySchema = z.object({
  status: z
    .enum(["ALL", BidStatus.PENDING, BidStatus.ACCEPTED, BidStatus.REJECTED, BidStatus.WITHDRAWN])
    .default("ALL"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type CreateBidInput = z.infer<typeof createBidSchema>;
export type UpdateBidInput = z.infer<typeof updateBidSchema>;
export type ListRequestBidsQuery = z.infer<typeof listRequestBidsQuerySchema>;
export type BiddingInsightsQuery = z.infer<typeof biddingInsightsQuerySchema>;
export type MyBidsQuery = z.infer<typeof myBidsQuerySchema>;
