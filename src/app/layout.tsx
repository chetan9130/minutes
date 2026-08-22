import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import "allotment/dist/style.css";

import { dark } from "@clerk/themes";
import { Providers } from "@/components/providers";
import { Toaster } from "sonner";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Minutes IDE",
  description: "AI Powered Virtual IDE",
  icons: {
    icon: "/logo.svg",
    shortcut: "/logo.svg",
    apple: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
          rel="stylesheet"
        />

        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700;800&family=Geist:wght@400;600&display=swap"
          rel="stylesheet"
        />
      </head>

      <body
        className={`${inter.variable} ${plexMono.variable} antialiased batcave-theme bg-surface-container-lowest text-on-surface font-body-md`}
      >
        <Providers>
          <Toaster
            richColors
            position="top-right"
            theme="dark"
          />

          {children}
        </Providers>
      </body>
    </html>
  );
}