import type { Metadata } from "next";
import { Cormorant_Garamond, Outfit } from "next/font/google";
import { ComplianceFooter } from "@/components/compliance/ComplianceFooter";
import { siteConfig } from "@/config/siteConfig";
import "./globals.css";

const display = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const body = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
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
        <div className="relative z-[1]">
          <ComplianceFooter />
        </div>
      </body>
    </html>
  );
}
