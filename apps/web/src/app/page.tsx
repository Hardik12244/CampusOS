export default function HomePage() {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-20 sm:py-28">
      <div className="max-w-2xl">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">
          Platform Architecture
        </p>

        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">
          CampusOS
        </h1>

        <p className="mt-4 text-lg leading-relaxed text-zinc-600 sm:text-xl">
          One platform. Everything happening inside your college.
        </p>

        <div className="mt-10 grid gap-4 border-t border-[var(--border)] pt-8 sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-xs font-medium text-[var(--muted)]">Web Client</p>
            <p className="mt-1 text-sm font-medium text-zinc-900">Next.js App Router</p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-xs font-medium text-[var(--muted)]">API Service</p>
            <p className="mt-1 text-sm font-medium text-zinc-900">Express REST API</p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="text-xs font-medium text-[var(--muted)]">Data Layer</p>
            <p className="mt-1 text-sm font-medium text-zinc-900">PostgreSQL + Prisma</p>
          </div>
        </div>
      </div>
    </section>
  );
}
