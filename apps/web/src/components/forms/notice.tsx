import type { ReactNode } from "react";
import type { Problem } from "../../lib/i18n/messages";

type Tone = "error" | "warning" | "info" | "success";

const icons: Record<Tone, ReactNode> = {
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11.5V16M12 8h.01" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </>
  ),
  warning: (
    <>
      <path d="M12 4 2.8 20h18.4z" />
      <path d="M12 10v4M12 17h.01" />
    </>
  ),
  success: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.4 2.4 4.6-5" />
    </>
  ),
};

export function Icon({ tone }: { tone: Tone }) {
  return (
    <svg className="tp-icon" viewBox="0 0 24 24" aria-hidden="true">
      {icons[tone]}
    </svg>
  );
}

// Icon, a bold-free headline and a muted detail line. Meaning never rests on colour alone: the
// icon and the words carry it. Errors interrupt assistive tech (alert); the rest wait (status).
export function Notice({
  tone = "info",
  title,
  detail,
  problem,
  children,
}: {
  tone?: Tone;
  title?: string;
  detail?: string | undefined;
  problem?: Problem;
  children?: ReactNode;
}) {
  const headline = problem?.title ?? title;
  const more = problem?.detail ?? detail;
  return (
    <div className={`tp-notice tp-notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon tone={tone} />
      <div>
        {headline}
        {more || children ? (
          <div className="tp-notice__detail">
            {more}
            {more && children ? " " : null}
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}
