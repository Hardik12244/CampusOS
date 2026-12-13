declare module "@cashfreepayments/cashfree-js" {
  export interface CashfreeCheckoutOptions {
    paymentSessionId: string;
    redirectTarget?: "_self" | "_blank" | "_modal" | HTMLElement;
  }

  export interface CashfreeCheckoutResult {
    error?: {
      message?: string;
    };
    redirect?: boolean;
    paymentDetails?: unknown;
  }

  export interface CashfreeInstance {
    checkout(options: CashfreeCheckoutOptions): Promise<CashfreeCheckoutResult>;
  }

  export function load(options: { mode: "sandbox" }): Promise<CashfreeInstance | null>;
}
