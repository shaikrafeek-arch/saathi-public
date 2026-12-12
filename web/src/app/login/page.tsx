"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck, KeyRound, Mail, ArrowRight } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { sanitizeNextPath } from "@/lib/supabase/safe-redirect";

type AuthMode = "magic" | "password";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = sanitizeNextPath(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<AuthMode>("magic");
  const [status, setStatus] = useState<{ type: "error" | "ok"; message: string } | null>(
    null
  );
  const [loading, setLoading] = useState(false);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setStatus(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          },
        });
        if (error) throw error;
        setStatus({
          type: "ok",
          message:
            "Sign-in link sent! Check your email and click the link to open Saathi Caregiver Dashboard.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push(safeNext);
        router.refresh();
      }
    } catch (err) {
      setStatus({
        type: "error",
        message: err instanceof Error ? err.message : "Could not sign in.",
      });
    } finally {
      setLoading(false);
    }
  }

  const submitLabel = mode === "magic" ? "Send Sign-In Link" : "Sign In";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-4 py-12 text-[#181C22]">
      <div className="m3-card w-full max-w-md rounded-3xl p-8">
        <div className="mb-6 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCE8FF] text-[#0B2A6B]">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#181C22]">
              Saathi Caregiver Dashboard
            </h1>
            <p className="text-xs text-[#525B69]">Invite-Only Caregiver Sign In</p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Sign-in method"
          className="mb-6 grid grid-cols-2 gap-1 rounded-full bg-[#EEF3F9] p-1 text-xs font-semibold sm:text-sm"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "magic"}
            onClick={() => switchMode("magic")}
            className={`min-h-11 cursor-pointer rounded-full py-2 transition focus-visible:ring-2 focus-visible:ring-[#1A56DB] ${
              mode === "magic"
                ? "bg-white text-[#1A56DB] shadow-xs"
                : "text-[#525B69] hover:text-[#181C22]"
            }`}
          >
            Email Link
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "password"}
            onClick={() => switchMode("password")}
            className={`min-h-11 cursor-pointer rounded-full py-2 transition focus-visible:ring-2 focus-visible:ring-[#1A56DB] ${
              mode === "password"
                ? "bg-white text-[#1A56DB] shadow-xs"
                : "text-[#525B69] hover:text-[#181C22]"
            }`}
          >
            Password
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="caregiver-login-email"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#525B69]"
            >
              <Mail className="h-3.5 w-3.5 text-[#1A56DB]" aria-hidden="true" /> Caregiver Email
            </label>
            <input
              id="caregiver-login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="caregiver@example.com"
              className="min-h-11 w-full rounded-2xl border border-[#D5DFEC] bg-[#F7F9FC] px-4 py-3 text-sm transition focus:border-[#1A56DB] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#1A56DB]"
            />
          </div>

          {mode === "magic" ? (
            <p className="rounded-2xl bg-[#EEF3F9] px-4 py-2.5 text-xs text-[#525B69]">
              No password needed — we&apos;ll email you a one-click sign-in link.
            </p>
          ) : (
            <div>
              <label
                htmlFor="caregiver-login-password"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#525B69]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#1A56DB]" aria-hidden="true" /> Password
              </label>
              <input
                id="caregiver-login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-11 w-full rounded-2xl border border-[#D5DFEC] bg-[#F7F9FC] px-4 py-3 text-sm transition focus:border-[#1A56DB] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#1A56DB]"
              />
            </div>
          )}

          {status && (
            <div
              role={status.type === "error" ? "alert" : "status"}
              aria-live="polite"
              className={`rounded-2xl px-4 py-3 text-sm ${
                status.type === "error"
                  ? "border border-[#F2B8B5] bg-[#FCE8E6] text-[#8C1D18]"
                  : "border border-[#A8DAB5] bg-[#E6F4EA] text-[#137333]"
              }`}
            >
              {status.message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1A56DB] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1649B8] disabled:opacity-60"
          >
            {loading ? "Please wait..." : submitLabel}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        <p className="mt-5 text-center text-xs leading-relaxed text-[#525B69]">
          Caregiver accounts are provisioned by your family admin. Ask your family
          caregivers if you need access.
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-4 py-12 text-sm text-[#525B69]">
          Loading sign-in...
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
