import Link from "next/link";
import type { ReactNode } from "react";
import { messages } from "../../lib/i18n/messages";
import { Wordmark } from "../ui/wordmark";

// Centred single column for the sign-in family of screens (the "Admin access" layout).
export function AuthShell({
  title,
  lead,
  children,
  footer = true,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
  footer?: boolean;
}) {
  return (
    <div className="auth">
      <div className="auth__column">
        <div className="auth__brand">
          <Wordmark />
        </div>
        <h1 className="t-h1 auth__title">{title}</h1>
        {lead ? <p className="auth__lead">{lead}</p> : null}
        {children}
        {footer ? (
          <p className="auth__footer">
            <Link href="/">{messages.common.backToWebsite}</Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}
