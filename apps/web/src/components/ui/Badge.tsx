import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "lime" | "lavender" | "sky" | "butter" | "coral" | "dark";

interface BadgeProps {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[#F4F3EF] text-[#44403C] border-[#E7E5E0]",
  lime: "bg-[#C8F36A] text-[#171717] border-[#B4DF56]",
  lavender: "bg-[#E9DFFF] text-[#3B2667] border-[#D6C6FE]",
  sky: "bg-[#DCEEFF] text-[#17406B] border-[#C1DDFC]",
  butter: "bg-[#FFF0A8] text-[#5C4800] border-[#F0DC7B]",
  coral: "bg-[#FFB6B6] text-[#6B1515] border-[#F49D9D]",
  dark: "bg-[#171717] text-white border-[#171717]",
};

export function Badge({ tone = "neutral", className = "", children }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium leading-none ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
