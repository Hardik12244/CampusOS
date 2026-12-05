import { Badge } from "@/components/ui/Badge";
import type { JobStatus } from "@/lib/api";
import { JOB_STATUS_META } from "@/lib/assignments";

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const meta = JOB_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
