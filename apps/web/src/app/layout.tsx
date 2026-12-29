import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { CampusIntro } from "@/components/CampusIntro";
import { Navbar } from "@/components/Navbar";
import { RealtimeProvider } from "@/components/RealtimeProvider";
import { ToastProvider } from "@/components/ui/Toast";
import { getServerAuth } from "@/lib/server-auth";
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
  themeColor: "#fafaf8",
};

interface RootLayoutProps {
  children: ReactNode;
}

const INTRO_PREPAINT_SCRIPT = `(function(){try{if(window.location.pathname!=="/")return;if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;document.documentElement.dataset.campusIntro="pending";}catch(e){}})();`;

export default async function RootLayout({ children }: RootLayoutProps) {
  const initialAuth = await getServerAuth();

  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_PREPAINT_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col bg-[#FAFAF8] text-[#171717] selection:bg-[#C8F36A] selection:text-[#171717]">
        <ToastProvider>
          <AuthProvider initialAuth={initialAuth}>
            <RealtimeProvider>
              <CampusIntro />
              <Navbar />
              <main className="flex flex-1 flex-col">{children}</main>
              <footer className="border-t border-[#E7E5E0] bg-white/80">
                <div className="mx-auto flex max-w-5xl flex-col gap-2 px-6 py-5 text-xs text-[#57534E] sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2 w-2 rounded-full bg-[#C8F36A] ring-1 ring-[#171717]" />
                    <span className="font-medium text-[#171717]">CampusOS</span>
                    <span>· Built for verified college communities</span>
                  </div>
                  <span>Student Identity & Campus Verification</span>
                </div>
              </footer>
            </RealtimeProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
