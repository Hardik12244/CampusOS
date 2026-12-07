import { redirect } from "next/navigation";
import { MyRequestsView } from "@/components/assignments/MyRequestsView";
import { getServerAuth } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

export default async function MyRequestsPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/my-requests");
  }

  return <MyRequestsView initialAuth={auth} />;
}
