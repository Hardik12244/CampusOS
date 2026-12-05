import { redirect } from "next/navigation";
import { MyJobsView } from "@/components/assignments/MyJobsView";
import { getServerAuth } from "@/lib/server-auth";

export default async function MyJobsPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/my-jobs");
  }

  return <MyJobsView initialAuth={auth} />;
}
