import type { HTMLAttributes, ReactNode } from "react";

export type CardTone = "default" | "subtle" | "lime" | "lavender" | "sky" | "butter" | "coral";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
  padding?: "none" | "sm" | "md" | "lg";
  children: ReactNode;
}

const TONE_CLASSES: Record<CardTone, string> = {
  default: "bg-white border-[#E7E5E0]",
  subtle: "bg-[#F4F3EF] border-[#E7E5E0]",
  lime: "bg-[#ECFAD0] border-[#D5EE9A]",
  lavender: "bg-[#F1EAFF] border-[#DFD2FF]",
  sky: "bg-[#E9F4FF] border-[#CDE4FE]",
  butter: "bg-[#FFF6CA] border-[#F6E48D]",
  coral: "bg-[#FFE7E7] border-[#FDC7C7]",
};

const PADDING_CLASSES = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

export function Card({
  tone = "default",
  padding = "md",
  className = "",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-3xl border shadow-[0_1px_2px_rgba(23,23,23,0.04)] ${TONE_CLASSES[tone]} ${PADDING_CLASSES[padding]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
