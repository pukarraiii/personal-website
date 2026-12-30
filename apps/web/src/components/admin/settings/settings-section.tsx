import type { ReactNode } from "react";

/** One settings group: a heading, one line of help, then its form. */
export function SettingsSection({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section className="tp-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="tp-lead-left">{lead}</p>
      {children}
    </section>
  );
}
