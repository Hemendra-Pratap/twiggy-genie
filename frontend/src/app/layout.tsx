import type { Metadata } from "next";
import { Suspense } from "react";
import { DM_Serif_Display, Inter } from "next/font/google";
import "./globals.css";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { AppShell } from "@/components/layout/AppShell";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const dmSerif = DM_Serif_Display({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-dm-serif",
});

export const metadata: Metadata = {
  title: "Twiggy Genie — Editorial AI Food Concierge",
  description:
    "Discover restaurants, explore menus, and order food through natural language with Twiggy Genie.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${dmSerif.variable}`}>
      <body className="min-h-screen bg-[#F8F6F0] text-[#292D29]">
        <QueryProvider>
          <Suspense fallback={<div className="min-h-screen bg-[#F8F6F0]" />}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </QueryProvider>
      </body>
    </html>
  );
}
