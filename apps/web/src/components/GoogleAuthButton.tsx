"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { publicEnv } from "@/lib/env";

interface GoogleAuthButtonProps {
  mode: "signup" | "login";
  nextPath?: string | null;
  disabled?: boolean;
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  cancelled: "Google sign-in was cancelled. You can try again or continue with email.",
  not_configured:
    "Google sign-in is not configured on the server yet. Please configure Google OAuth credentials or continue with email.",
  invalid_state: "Your Google sign-in session expired or could not be verified. Please try again.",
  email_unverified: "Your Google email address must be verified by Google before signing in.",
  account_conflict:
    "This email or Google account is already linked to a different CampusOS account.",
  account_inactive: "This account is currently suspended or inactive.",
  failed: "Unable to complete Google authentication right now. Please try again.",
};

export function getGoogleOAuthErrorMessage(errorKey: string | null): string | null {
  if (!errorKey) {
    return null;
  }
  return OAUTH_ERROR_MESSAGES[errorKey] ?? OAUTH_ERROR_MESSAGES.failed ?? null;
}

export function GoogleLogoIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function GoogleAuthButton({ mode, nextPath, disabled = false }: GoogleAuthButtonProps) {
  const [redirecting, setRedirecting] = useState(false);

  function getGoogleAuthHref(): string {
    const params = new URLSearchParams();
    params.set("mode", mode);
    if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
      params.set("next", nextPath);
    }
    return `${publicEnv.NEXT_PUBLIC_API_URL}/api/auth/google?${params.toString()}`;
  }

  return (
    <a
      href={disabled ? undefined : getGoogleAuthHref()}
      aria-disabled={disabled || redirecting}
      onClick={(event) => {
        if (disabled || redirecting) {
          event.preventDefault();
          return;
        }
        setRedirecting(true);
      }}
      className={`flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-[#E7E5E0] bg-white px-5 text-sm font-semibold text-[#171717] shadow-2xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8F36A]/80 ${
        disabled || redirecting
          ? "pointer-events-none cursor-not-allowed opacity-60"
          : "cursor-pointer hover:border-[#D6D3CD] hover:bg-[#FAFAF8] active:bg-[#F4F3EF]"
      }`}
    >
      {redirecting ? (
        <Loader2 className="h-4 w-4 animate-spin text-[#57534E]" aria-hidden="true" />
      ) : (
        <GoogleLogoIcon className="h-5 w-5 shrink-0" />
      )}
      <span>{redirecting ? "Redirecting to Google..." : "Continue with Google"}</span>
    </a>
  );
}

export function OAuthDivider({ label = "OR CONTINUE WITH EMAIL" }: { label?: string }) {
  return (
    <div className="relative flex items-center py-1" role="separator" aria-label={label}>
      <div className="flex-grow border-t border-[#E7E5E0]" />
      <span className="mx-3 shrink-0 text-[11px] font-semibold tracking-wider text-[#78716C] uppercase">
        {label}
      </span>
      <div className="flex-grow border-t border-[#E7E5E0]" />
    </div>
  );
}
