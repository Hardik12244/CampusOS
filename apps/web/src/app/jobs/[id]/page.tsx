import { notFound, redirect } from "next/navigation";
import { JobWorkspaceClient } from "@/components/assignments/JobWorkspaceClient";
import { getServerAuth, getServerJobDetails } from "@/lib/server-auth";

interface JobDetailsPageProps {
  params: Promise<{ id: string }>;
}

export default async function JobDetailsPage({ params }: JobDetailsPageProps) {
  const { id } = await params;
  const [auth, jobResult] = await Promise.all([getServerAuth(), getServerJobDetails(id)]);

  if (!auth || jobResult.unauthorized) {
    redirect(`/login?next=${encodeURIComponent(`/jobs/${id}`)}`);
  }

  const { details } = jobResult;
  if (!details) {
    notFound();
  }

  return <JobWorkspaceClient initialDetails={details} currentUserId={auth.user.id} />;
}
