import { isPreviewAllowed, isServiceRoleConfigured, isSupabaseConfigured } from "./config";
import { getPreviewStore } from "./demo-data";
import { createSupabaseServerClient, createSupabaseServiceClient } from "./server";

export interface CaregiverSession {
  mode: "live" | "preview";
  familyId: string;
  memberId: string | null;
  canonicalName: string;
  role: "admin" | "co_admin" | "care_circle" | "preview";
  email: string | null;
  userId: string | null;
}

export class CaregiverAuthError extends Error {
  readonly status: 401 | 403 | 503;

  constructor(message: string, status: 401 | 403 | 503) {
    super(message);
    this.name = "CaregiverAuthError";
    this.status = status;
  }
}

const CAREGIVER_ROLES = new Set(["admin", "co_admin", "care_circle"]);

export async function requireCaregiverSession(): Promise<CaregiverSession> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
    if (!isPreviewAllowed()) {
      throw new CaregiverAuthError("Service configuration unavailable", 503);
    }
    const store = getPreviewStore();
    return {
      mode: "preview",
      familyId: store.family.id,
      memberId: "m-imran",
      canonicalName: "Imran (Preview)",
      role: "preview",
      email: null,
      userId: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new CaregiverAuthError("Authentication required", 401);
  }

  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const familyId =
    typeof appMeta.family_id === "string" ? appMeta.family_id.trim() : "";
  const memberIdHint =
    typeof appMeta.member_id === "string" ? appMeta.member_id.trim() : "";

  if (!familyId) {
    throw new CaregiverAuthError(
      "Account is not linked to a Saathi family",
      403
    );
  }

  if (!memberIdHint) {
    throw new CaregiverAuthError("Caregiver membership required", 403);
  }

  const service = createSupabaseServiceClient();
  const { data: members, error: memberError } = await service
    .from("family_members")
    .select("id, family_id, canonical_name, role")
    .eq("family_id", familyId)
    .in("role", ["admin", "co_admin", "care_circle"])
    .order("created_at", { ascending: true });

  if (memberError || !members || members.length === 0) {
    throw new CaregiverAuthError("Caregiver membership required", 403);
  }

  const matched = members.find((m) => m.id === memberIdHint);

  if (!matched || !CAREGIVER_ROLES.has(String(matched.role))) {
    throw new CaregiverAuthError("Caregiver membership required", 403);
  }

  return {
    mode: "live",
    familyId,
    memberId: matched.id as string,
    canonicalName: String(matched.canonical_name || "Caregiver"),
    role: matched.role as "admin" | "co_admin" | "care_circle",
    email: user.email ?? null,
    userId: user.id,
  };
}

export async function getOptionalCaregiverSession(): Promise<CaregiverSession | null> {
  try {
    return await requireCaregiverSession();
  } catch {
    return null;
  }
}
