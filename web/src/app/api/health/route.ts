import { NextResponse } from "next/server";
import { isServiceRoleConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServiceClient } from "@/lib/supabase/server";

export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  const serviceRoleReady = isServiceRoleConfigured();
  const timestamp = new Date().toISOString();

  if (!supabaseConfigured || !serviceRoleReady) {
    return NextResponse.json({
      ok: true,
      supabase: "preview",
      supabaseConfigured,
      mode: "preview",
      timestamp,
    });
  }

  let supabaseStatus: "ok" | "error" = "ok";
  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.from("families").select("id").limit(1);
    if (error) {
      supabaseStatus = "error";
    }
  } catch {
    supabaseStatus = "error";
  }

  return NextResponse.json({
    ok: true,
    supabase: supabaseStatus,
    supabaseConfigured,
    mode: "live",
    timestamp,
  });
}
