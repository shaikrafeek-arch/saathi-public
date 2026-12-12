import { redirect } from "next/navigation";
import SaathiDashboard from "@/components/SaathiDashboard";
import { getOptionalCaregiverSession } from "@/lib/supabase/auth";
import { loadDashboardData } from "@/lib/supabase/dashboard-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getOptionalCaregiverSession();
  if (!session) {
    redirect("/login?next=/");
  }

  const initialData = await loadDashboardData(session);

  return (
    <SaathiDashboard
      initialData={initialData}
      currentCaregiver={{
        memberId: session.memberId,
        canonicalName: session.canonicalName,
        role: session.role,
        email: session.email,
      }}
    />
  );
}
