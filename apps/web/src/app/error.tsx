"use client";

import { useEffect } from "react";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorBoundary({ error, reset }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error("Route error boundary caught error:", error);
  }, [error]);
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-20">
      <div className="max-w-md">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">Error</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          An unexpected error occurred while rendering this view.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={reset}
            className="inline-flex cursor-pointer items-center rounded-md bg-zinc-950 px-4 py-2 text-sm font-medium text-zinc-50 transition-colors hover:bg-zinc-800"
          >
            Try again
          </button>
        </div>
      </div>
    </section>
  );
}
