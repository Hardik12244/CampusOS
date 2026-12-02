import Link from "next/link";
import { SparkSticker } from "@/components/ui/Illustrations";

export default function NotFoundPage() {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
      <div className="rounded-3xl border border-[#E7E5E0] bg-white p-10 shadow-xs max-w-md w-full">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF0A8] border border-[#171717]/15">
          <SparkSticker className="h-8 w-8" />
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-[#78716C]">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#171717]">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
          The page you are looking for does not exist or may have moved.
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-full bg-[#171717] px-6 text-sm font-medium text-white transition-colors hover:bg-[#2a2a2a]"
          >
            Back to CampusOS
          </Link>
        </div>
      </div>
    </section>
  );
}
