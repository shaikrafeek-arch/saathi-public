import { redirect } from "next/navigation";
import { VaultApproveClient } from "@/components/VaultApproveClient";
import { getOptionalCaregiverSession } from "@/lib/supabase/auth";

export const dynamic = "force-dynamic";

export default async function VaultApprovePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const session = await getOptionalCaregiverSession();

  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/vault/approve/${token}`)}`);
  }

  return (
    <VaultApproveClient
      token={token}
      caregiverName={session.canonicalName}
      mode={session.mode}
    />
  );
}
