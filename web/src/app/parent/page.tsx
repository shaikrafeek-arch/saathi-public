import type { Metadata, Viewport } from "next";
import { ParentPwaClient } from "@/components/ParentPwaClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Saathi — Family Care Companion",
  description:
    "Simple 1-tap care view for upcoming visits, reminders, and verified doctor notes.",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0B5D75",
};

interface ParentPageProps {
  searchParams: Promise<{ t?: string }>;
}

export default async function ParentPage({ searchParams }: ParentPageProps) {
  const resolved = await searchParams;
  const initialToken = typeof resolved?.t === "string" ? resolved.t : "";
  return <ParentPwaClient initialToken={initialToken} />;
}
