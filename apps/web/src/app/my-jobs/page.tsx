import { redirect } from "next/navigation";
import { MyJobsView } from "@/components/assignments/MyJobsView";
import { getServerAuth, getServerInitialMyJobs } from "@/lib/server-auth";

export default async function MyJobsPage() {
  const [auth, initialData] = await Promise.all([getServerAuth(), getServerInitialMyJobs()]);

  if (!auth) {
    redirect("/login?next=/my-jobs");
  }

  return <MyJobsView initialAuth={auth} initialData={initialData} />;
}
