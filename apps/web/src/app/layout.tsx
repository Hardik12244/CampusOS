import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "CampusOS",
    template: "%s | CampusOS",
  },
  description: "One platform. Everything happening inside your college.",
  applicationName: "CampusOS",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fafafa",
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)] selection:bg-zinc-900 selection:text-zinc-50">
        <header className="border-b border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-zinc-950 text-xs font-semibold text-zinc-50"
              >
                C
              </span>
              <span className="text-sm font-semibold tracking-tight text-zinc-950">CampusOS</span>
            </div>
            <span className="rounded-full border border-[var(--border)] bg-zinc-50 px-2.5 py-0.5 text-xs font-medium text-zinc-600">
              Foundation
            </span>
          </div>
        </header>

        <main className="flex flex-1 flex-col">{children}</main>

        <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
          <div className="mx-auto flex max-w-5xl flex-col gap-1 px-6 py-4 text-xs text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
            <span>CampusOS</span>
            <span>Technical Foundation · Phase 1</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
