import { redirect } from "next/navigation";
import { AccountSettingsView } from "@/components/AccountSettingsView";
import { getServerAuth } from "@/lib/server-auth";

export default async function AccountSettingsPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/settings/account");
  }

  return <AccountSettingsView initialAuth={auth} />;
}
