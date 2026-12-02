import type { ReactNode } from "react";

interface EmptyStateProps {
  illustration?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ illustration, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#D6D3CD] bg-[#FAFAF8] px-6 py-12 text-center">
      {illustration && <div className="mb-4">{illustration}</div>}
      <h3 className="text-base font-semibold text-[#171717]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[#57534E]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
