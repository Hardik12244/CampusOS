export interface PaymentSplitBreakdown {
  grossAmountPaise: number;
  platformFeeBps: number;
  platformFeePaise: number;
  makerSharePaise: number;
}

/**
 * Computes exact integer-paise split values between the platform and the maker.
 * Guarantees `platformFeePaise + makerSharePaise === grossAmountPaise`.
 */
export function calculateSplitAmounts(
  grossAmountPaise: number,
  platformFeeBps: number,
): PaymentSplitBreakdown {
  if (!Number.isInteger(grossAmountPaise) || grossAmountPaise <= 0) {
    throw new Error("grossAmountPaise must be a positive integer");
  }
  if (!Number.isInteger(platformFeeBps) || platformFeeBps < 0 || platformFeeBps > 10_000) {
    throw new Error("platformFeeBps must be an integer between 0 and 10000");
  }

  const platformFeePaise = Math.round((grossAmountPaise * platformFeeBps) / 10_000);
  const makerSharePaise = grossAmountPaise - platformFeePaise;

  return {
    grossAmountPaise,
    platformFeeBps,
    platformFeePaise,
    makerSharePaise,
  };
}

/**
 * Cashfree PG REST APIs accept INR decimal numbers up to 2 decimal places.
 * Storage and calculations remain in integer paise everywhere in CampusOS.
 */
export function paiseToCashfreeRupees(amountPaise: number): number {
  if (!Number.isInteger(amountPaise) || amountPaise < 0) {
    throw new Error("amountPaise must be a non-negative integer");
  }
  return Number((amountPaise / 100).toFixed(2));
}

export function cashfreeRupeesToPaise(rupees: number | string | null | undefined): number {
  if (rupees === null || rupees === undefined || rupees === "") {
    return 0;
  }
  const numeric = typeof rupees === "string" ? Number(rupees) : rupees;
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw new Error("Invalid INR amount received from Cashfree");
  }
  return Math.round(numeric * 100);
}
