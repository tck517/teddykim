import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ChromeGate } from "@/components/ChromeGate";
import { PlausibleScript } from "@/components/PlausibleScript";
import { UtmCapture } from "@/components/newsletter/UtmCapture";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getFallbackOrigin } from "@/lib/request-origin";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getFallbackOrigin()),
  title: {
    default: "teddykim.com",
    template: "%s | teddykim.com",
  },
  description:
    "Deep-dive engineering notes, @teddykim YouTube video companions, and downloadable checklists.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="flex min-h-screen flex-col antialiased tracking-tight">
        <a href="#main-content" className="skip-link sr-only">
          Skip to main content
        </a>
        <PlausibleScript />
        <UtmCapture />
        <ChromeGate>
          <SiteHeader />
        </ChromeGate>
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <ChromeGate>
          <SiteFooter />
        </ChromeGate>
      </body>
    </html>
  );
}
