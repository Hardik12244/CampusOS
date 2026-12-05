import { redirect } from "next/navigation";
import { MyBidsView } from "@/components/assignments/MyBidsView";
import { getServerAuth } from "@/lib/server-auth";

export default async function MyBidsPage() {
  const auth = await getServerAuth();

  if (!auth) {
    redirect("/login?next=/my-bids");
  }

  return <MyBidsView initialAuth={auth} />;
}
