import { redirect } from "next/navigation";
import { MarketplaceBrowser } from "@/components/assignments/MarketplaceBrowser";
import { getServerAuth } from "@/lib/server-auth";

export default async function AssignmentsMarketplacePage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/assignments");
  }

  return <MarketplaceBrowser initialAuth={auth} />;
}
