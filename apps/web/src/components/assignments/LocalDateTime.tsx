"use client";

import { useEffect, useState } from "react";
import { formatLocalDateTime } from "@/lib/assignments";

export function LocalDateTime({ iso }: { iso: string }) {
  const [formatted, setFormatted] = useState<string>("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFormatted(formatLocalDateTime(iso));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [iso]);

  if (!formatted) {
    return <time dateTime={iso}>{iso.slice(0, 16).replace("T", " ")} UTC</time>;
  }

  return <time dateTime={iso}>{formatted}</time>;
}
