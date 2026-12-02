import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ComplianceFooter } from "@/components/compliance/ComplianceFooter";
import { siteConfig } from "@/config/siteConfig";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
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
        className={`${geistSans.variable} ${geistMono.variable} flex min-h-screen flex-col bg-zinc-950 text-zinc-100 antialiased`}
      >
        <main className="flex-1">{children}</main>
        <ComplianceFooter />
      </body>
    </html>
  );
}
