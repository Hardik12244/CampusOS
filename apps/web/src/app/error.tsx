"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorBoundary({ error, reset }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error("Route error boundary caught error:", error);
  }, [error]);

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
      <div className="w-full max-w-md rounded-3xl border border-[#FDC7C7] bg-[#FFE7E7] p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#991B1B]">
          Something went wrong
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#171717]">
          Unable to load this page
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
          An unexpected error occurred while rendering this view.
        </p>
        <div className="mt-6 flex justify-center">
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
        </div>
      </div>
    </section>
  );
}
