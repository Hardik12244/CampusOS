interface AvatarProps {
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-16 w-16 text-lg",
  xl: "h-24 w-24 text-2xl",
};

const PASTEL_BG = [
  "bg-[#C8F36A] text-[#171717]",
  "bg-[#E9DFFF] text-[#2F1D57]",
  "bg-[#DCEEFF] text-[#143963]",
  "bg-[#FFF0A8] text-[#4A3A00]",
  "bg-[#FFB6B6] text-[#5B1313]",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function getToneIndex(name: string): number {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return sum % PASTEL_BG.length;
}

export function Avatar({ name, imageUrl, size = "md", className = "" }: AvatarProps) {
  const tone = PASTEL_BG[getToneIndex(name)] ?? PASTEL_BG[0]!;

  if (imageUrl) {
    return (
      // Standard img supports dynamic local API uploads and configurable S3/R2 CDNs cleanly.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={`${name}'s profile picture`}
        className={`shrink-0 rounded-full border border-[#E7E5E0] object-cover ${SIZE_CLASSES[size]} ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={`${name} avatar`}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-black/10 font-semibold tracking-tight ${tone} ${SIZE_CLASSES[size]} ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}
