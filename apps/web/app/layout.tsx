import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";

import { SessionProvider } from "@/lib/session";

import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans"
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono"
});

export const metadata: Metadata = {
  title: "OpenStream",
  description: "Self-hostable live streaming studio and multistream platform."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="font-[var(--font-sans)]">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
