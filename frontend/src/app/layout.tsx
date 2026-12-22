import type { Metadata, Viewport } from "next";
import { Poppins, Space_Grotesk } from "next/font/google";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { AlertProvider } from "@/components/ui";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import ActivityTrackerInitializer from "@/components/ActivityTrackerInitializer";
import RefCapture from "@/components/RefCapture";
import { ErrorMonitor } from "@/components/ErrorMonitor";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "EPIX Esports",
  description:
    "Your hub for PUBG Mobile tournaments — upcoming events, live matches, and past results.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "EPIX", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0b1020" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${poppins.variable} ${spaceGrotesk.variable} h-full`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col antialiased" suppressHydrationWarning>
        <AlertProvider>
          <ErrorMonitor />
          <LanguageSwitcher />
          <ErrorBoundary>
            <ActivityTrackerInitializer />
            <RefCapture />
            <main className="flex-1">{children}</main>
            <SiteFooter />
          </ErrorBoundary>
        </AlertProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
