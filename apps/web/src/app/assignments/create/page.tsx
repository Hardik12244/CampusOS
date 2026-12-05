import { ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AssignmentForm } from "@/components/assignments/AssignmentForm";
import { Badge } from "@/components/ui/Badge";
import { getServerAuth } from "@/lib/server-auth";

export default async function CreateAssignmentPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/assignments/create");
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href="/assignments"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] transition-colors hover:text-[#171717]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Marketplace
        </Link>

        <div>
          <Badge tone="lime">
            <Sparkles className="h-3.5 w-3.5" />
            New Assignment Request
          </Badge>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717]">
            Post an assignment request
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
            Describe what you need, set your expected budget and deadline, and optionally attach
            question sheets or sample references for students at your college.
          </p>
        </div>

        <AssignmentForm mode="create" />
      </div>
    </div>
  );
}
