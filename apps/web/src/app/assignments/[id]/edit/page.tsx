import { ArrowLeft, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AssignmentForm } from "@/components/assignments/AssignmentForm";
import { Badge } from "@/components/ui/Badge";
import { getServerAssignmentRequest, getServerAuth } from "@/lib/server-auth";

interface EditAssignmentPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditAssignmentPage({ params }: EditAssignmentPageProps) {
  const { id } = await params;
  const auth = await getServerAuth();

  if (!auth) {
    redirect(`/login?next=${encodeURIComponent(`/assignments/${id}/edit`)}`);
  }

  const { request, unauthorized, forbidden } = await getServerAssignmentRequest(id);
  if (unauthorized) {
    redirect(`/login?next=${encodeURIComponent(`/assignments/${id}/edit`)}`);
  }
  if (forbidden || !request) {
    notFound();
  }

  if (!request.isOwner || request.status === "CANCELLED" || request.status === "AWARDED") {
    redirect(`/assignments/${id}`);
  }

  return (
    <div className="bg-subtle-grid flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href={`/assignments/${id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] transition-colors hover:text-[#171717]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to request details
        </Link>

        <div>
          <Badge tone="butter">
            <Pencil className="h-3.5 w-3.5" />
            Edit Assignment Request
          </Badge>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717]">
            Update your request
          </h1>
          <p className="mt-1.5 text-sm text-[#57534E]">
            Modify details, budget, deadline, or reference files for your request.
          </p>
        </div>

        <AssignmentForm mode="edit" initialRequest={request} />
      </div>
    </div>
  );
}
