import { redirect } from "next/navigation";
import { MarketplaceBrowser } from "@/components/assignments/MarketplaceBrowser";
import { getServerAuth, getServerInitialAssignments } from "@/lib/server-auth";

export default async function AssignmentsMarketplacePage() {
  const [auth, initialData] = await Promise.all([getServerAuth(), getServerInitialAssignments()]);

  if (!auth) {
    redirect("/login?next=/assignments");
  }

  return <MarketplaceBrowser initialAuth={auth} initialData={initialData} />;
}
