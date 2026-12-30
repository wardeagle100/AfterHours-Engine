import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import { SiteFooter } from "@/components/compliance/SiteFooter";
import { StageBackdrop } from "@/components/stage/StageBackdrop";
import { siteConfig } from "@/config/siteConfig";
import { GeoProvider, type ViewerGeo } from "@/lib/geoContext";
import "./globals.css";

/** Self-hosted (build-safe): Google Fonts fetch via next/font/google fails in CI/agents. */
const display = localFont({
  src: [
    {
      path: "./fonts/cg-normal.woff2",
      weight: "300 700",
      style: "normal",
    },
    {
      path: "./fonts/cg-italic.woff2",
      weight: "300 700",
      style: "italic",
    },
  ],
  variable: "--font-cormorant",
  display: "swap",
});

const body = localFont({
  src: [{ path: "./fonts/pjs.woff2", weight: "200 800", style: "normal" }],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Hush 412 — Behind the Door",
  description: `Step inside Room 412. An interactive Velvet Noir romance with ${siteConfig.character.name}, an AI-generated fictional character. 18+ interactive fiction.`,
  applicationName: "Hush 412",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icons/hush-412-icon.svg",
    apple: "/icons/hush-412-icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Hush 412",
  },
  openGraph: {
    title: "Hush 412 — Behind the Door",
    siteName: "Hush 412",
    description:
      "Step inside Room 412. An interactive Velvet Noir romance. 18+ interactive fiction.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#060408",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

async function readViewerGeo(): Promise<ViewerGeo> {
  const h = await headers();
  const country = h.get("x-ah-country") || null;
  const region = h.get("x-ah-region") || null;
  return { country, region, regulated: h.get("x-ah-regulated") === "1" };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const geo = await readViewerGeo();
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body className="flex min-h-screen flex-col text-[var(--foreground)] antialiased">
        <GeoProvider geo={geo}>
          <StageBackdrop />
          <main className="relative z-[2] flex-1">{children}</main>
          {/* Below fixed drawers (portaled at z-50+) so inputs are never covered. */}
          <div className="relative z-[1]">
            <SiteFooter />
          </div>
        </GeoProvider>
      </body>
    </html>
  );
}
