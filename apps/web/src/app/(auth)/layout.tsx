import type { Metadata } from "next";
import type { ReactNode } from "react";

// Sign-in screens are not for search engines or sharing.
export const metadata: Metadata = {
  title: { default: "Sign in", template: "%s | Tarakhuk Pukar" },
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <main id="main">{children}</main>;
}
