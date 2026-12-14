import type { Metadata } from "next";
import localFont from "next/font/local";
import { ComplianceBar } from "@/components/compliance/ComplianceBar";
import { ComplianceFooter } from "@/components/compliance/ComplianceFooter";
import { siteConfig } from "@/config/siteConfig";
import "./globals.css";

/** Self-hosted (build-safe): Google Fonts fetch via next/font/google fails in CI/agents. */
const display = localFont({
  src: [
    { path: "./fonts/cormorant-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/cormorant-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/cormorant-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/cormorant-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-cormorant",
  display: "swap",
});

const body = localFont({
  src: [
    { path: "./fonts/outfit-300.woff2", weight: "300", style: "normal" },
    { path: "./fonts/outfit-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/outfit-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/outfit-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/outfit-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${siteConfig.studio.name} — ${siteConfig.series.title}`,
  description: `${siteConfig.series.title} featuring ${siteConfig.character.name}. Interactive adult series by ${siteConfig.studio.name}.`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${display.variable} ${body.variable} flex min-h-screen flex-col text-[var(--foreground)] antialiased`}
      >
        <div className="ah-ambient" aria-hidden />
        <main className="relative z-[1] flex-1">{children}</main>
        {/* Keep footer below fixed drawers (portaled at z-50); same z as main
            previously let the footer stacking context paint over drawer inputs. */}
        <div className="relative z-0">
          <ComplianceBar />
          <ComplianceFooter />
        </div>
      </body>
    </html>
  );
}
