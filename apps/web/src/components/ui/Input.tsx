import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

const BASE_INPUT_CLASSES =
  "w-full rounded-2xl border border-[#E7E5E0] bg-white px-4 text-sm text-[#171717] placeholder:text-[#A8A29E] transition-colors focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#C8F36A]/70 disabled:cursor-not-allowed disabled:bg-[#F4F3EF] disabled:text-[#78716C]";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ hasError = false, className = "", ...props }: InputProps) {
  return (
    <input
      className={`${BASE_INPUT_CLASSES} h-11 ${hasError ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#FFB6B6]/70" : ""} ${className}`}
      {...props}
    />
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({ hasError = false, className = "", ...props }: TextareaProps) {
  return (
    <textarea
      className={`${BASE_INPUT_CLASSES} min-h-[112px] py-3 leading-relaxed ${hasError ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#FFB6B6]/70" : ""} ${className}`}
      {...props}
    />
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export function Select({ hasError = false, className = "", children, ...props }: SelectProps) {
  return (
    <select
      className={`${BASE_INPUT_CLASSES} h-11 ${hasError ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#FFB6B6]/70" : ""} ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}
