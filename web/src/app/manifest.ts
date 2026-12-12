import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Saathi — Family Care Companion",
    short_name: "Saathi",
    description:
      "Simple 1-tap care companion for parents: upcoming visits, reminders, and verified doctor notes.",
    start_url: "/parent",
    scope: "/",
    display: "standalone",
    background_color: "#F8F7F4",
    theme_color: "#0B5D75",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
