import { Badge } from "@/components/ui/Badge";
import type { BidStatus } from "@/lib/api";
import { BID_STATUS_META } from "@/lib/assignments";

export function BidStatusBadge({ status }: { status: BidStatus }) {
  const meta = BID_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
