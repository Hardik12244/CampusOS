import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { Card } from "@/components/ui/Card";
import { getServerAuth } from "@/lib/server-auth";

export default async function AdminPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/admin");
  }

  if (auth.user.platformRole !== "PLATFORM_ADMIN") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <Card className="p-8 text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFB6B6]/45 text-[#991B1B]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[#171717]">Platform Admin Access Required</h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Your account does not hold the <code>PLATFORM_ADMIN</code> role. All admin APIs and
            moderation actions are enforced on the backend.
          </p>
          <div className="mt-6">
            <Link
              href="/assignments"
              className="inline-flex rounded-full bg-[#171717] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2a2a2a]"
            >
              Return to Marketplace
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  return <AdminDashboardClient />;
}
