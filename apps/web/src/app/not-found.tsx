import Link from "next/link";

export default function NotFoundPage() {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-20">
      <div className="max-w-md">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">404</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950">Page not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          The page you requested does not exist or has not been created yet.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex items-center rounded-md bg-zinc-950 px-4 py-2 text-sm font-medium text-zinc-50 transition-colors hover:bg-zinc-800"
          >
            Return home
          </Link>
        </div>
      </div>
    </section>
  );
}
