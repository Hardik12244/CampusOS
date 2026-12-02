"use client";

import { useEffect } from "react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error("Global error boundary caught error:", error);
  }, [error]);
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#fafafa] px-6 text-[#09090b]">
        <div className="max-w-md">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-500">
            Application Error
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Unable to load CampusOS</h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600">
            An unexpected application error occurred.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 inline-flex cursor-pointer items-center rounded-md bg-zinc-950 px-4 py-2 text-sm font-medium text-zinc-50 hover:bg-zinc-800"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
