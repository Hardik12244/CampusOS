import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NotificationsPageClient } from "@/components/notifications/NotificationsPageClient";
import { getServerAuth, getServerInitialNotifications } from "@/lib/server-auth";

export const metadata: Metadata = {
  title: "Notifications",
};

export default async function NotificationsPage() {
  const [auth, initialData] = await Promise.all([getServerAuth(), getServerInitialNotifications()]);
  if (!auth) {
    redirect("/login?next=/notifications");
  }

  return <NotificationsPageClient initialData={initialData} />;
}
