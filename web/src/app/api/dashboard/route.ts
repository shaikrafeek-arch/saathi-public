import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { loadDashboardData } from "@/lib/supabase/dashboard-data";

export async function GET() {
  try {
    const session = await requireCaregiverSession();
    const data = await loadDashboardData(session);
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[GET /api/dashboard] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to load dashboard" },
      { status: 500 }
    );
  }
}
