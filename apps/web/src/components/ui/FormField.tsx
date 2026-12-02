import type { ReactNode } from "react";

interface FormFieldProps {
  id: string;
  label: string;
  helperText?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}

export function FormField({
  id,
  label,
  helperText,
  error,
  optional = false,
  children,
}: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-[#171717]">
          {label}
        </label>
        {optional && <span className="text-xs text-[#78716C]">Optional</span>}
      </div>
      {children}
      {error ? (
        <p className="text-xs font-medium text-[#B91C1C]" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-xs text-[#78716C]">{helperText}</p>
      ) : null}
    </div>
  );
}
