import { Badge } from "@/components/ui/Badge";
import type { AssignmentRequestStatus } from "@/lib/api";
import { STATUS_META } from "@/lib/assignments";

export function StatusBadge({ status }: { status: AssignmentRequestStatus }) {
  const meta = STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
