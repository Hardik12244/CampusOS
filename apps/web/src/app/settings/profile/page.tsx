import { redirect } from "next/navigation";
import { ProfileSettingsForm } from "@/components/ProfileSettingsForm";
import { getServerAuth } from "@/lib/server-auth";

export default async function ProfileSettingsPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/settings/profile");
  }

  return <ProfileSettingsForm initialAuth={auth} />;
}
