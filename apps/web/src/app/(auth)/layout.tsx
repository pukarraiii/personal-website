import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import type { ReactNode } from "react";

// The sign-in design uses IBM Plex; the public site keeps Inter. Fonts load only on these screens.
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
  display: "swap",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-plex-mono",
  display: "swap",
});

// Sign-in screens are not for search engines or sharing.
export const metadata: Metadata = {
  title: { default: "Sign in", template: "%s | Tarakhuk Pukar" },
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" className={`${plexSans.variable} ${plexMono.variable}`}>
      {children}
    </main>
  );
}
