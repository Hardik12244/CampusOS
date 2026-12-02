import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "lime" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#171717] text-white hover:bg-[#2a2a2a] active:bg-[#0f0f0f] shadow-xs border border-transparent",
  lime: "bg-[#C8F36A] text-[#171717] hover:bg-[#B9E855] active:bg-[#ABD947] shadow-xs border border-[#b4df56]",
  secondary:
    "bg-white text-[#171717] border border-[#E7E5E0] hover:bg-[#F4F3EF] active:bg-[#eceae3] shadow-2xs",
  ghost: "bg-transparent text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]",
  danger:
    "bg-[#FFF1F1] text-[#991B1B] border border-[#FECACA] hover:bg-[#FFE4E4] active:bg-[#FFD6D6]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-sm rounded-full",
  md: "h-11 px-5 text-sm rounded-full",
  lg: "h-12 px-6 text-base rounded-full",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  type = "button",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#171717] disabled:cursor-not-allowed disabled:opacity-55 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
