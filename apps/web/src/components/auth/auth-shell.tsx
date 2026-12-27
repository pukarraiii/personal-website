"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { messages } from "../../lib/i18n/messages";

const THEME_KEY = "tp-theme"; // a harmless display preference, never a credential

function Contours({ side }: { side: "left" | "right" }) {
  return (
    <div className={`tp-art tp-art--${side}`} aria-hidden="true">
      <svg viewBox="0 0 840 900" preserveAspectRatio="xMidYMid slice">
        <g className="thin">
          <path d="M-40 120C140 60 260 210 430 170S700 20 880 90" />
          <path d="M-40 170C150 110 250 265 440 225S700 75 880 145" />
          <path d="M-40 220C160 165 245 315 450 280S700 135 880 200" />
          <path d="M-40 330C170 270 250 420 470 385S710 250 880 310" />
          <path d="M-40 385C180 325 260 470 475 440S715 305 880 365" />
          <path d="M-40 440C190 385 270 525 480 495S720 365 880 420" />
          <path d="M-40 550C180 510 300 640 500 605S730 480 880 530" />
          <path d="M-40 605C180 565 310 695 505 660S735 540 880 585" />
          <path d="M-40 660C180 625 320 745 510 715S740 600 880 640" />
          <path d="M-40 775C190 735 320 850 520 815S750 710 880 750" />
          <path d="M-40 830C195 790 330 905 525 870S755 765 880 805" />
        </g>
        <g className="strong">
          <path d="M-40 275C165 220 245 365 460 332S705 195 880 255" />
          <path d="M-40 495C195 445 285 580 490 550S725 420 880 475" />
          <path d="M-40 718C185 680 320 800 515 765S745 655 880 695" />
        </g>
      </svg>
    </div>
  );
}

// The sign-in family of screens: contour art either side, one centred column, theme switch.
export function AuthShell({
  title,
  lead,
  notices,
  children,
  footer = true,
}: {
  title: string;
  lead?: string;
  notices?: ReactNode;
  children: ReactNode;
  footer?: boolean;
}) {
  // First visit follows the device; after the owner picks one, that choice is kept.
  const [theme, setTheme] = useState<"auto" | "dark" | "light">("auto");
  const [deviceLight, setDeviceLight] = useState(false);

  useEffect(() => {
    setDeviceLight(window.matchMedia("(prefers-color-scheme: light)").matches);
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      /* storage blocked: keep following the device */
    }
  }, []);

  const light = theme === "light" || (theme === "auto" && deviceLight);

  const toggle = () => {
    const next = light ? "dark" : "light";
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className={`tp ${theme === "light" ? "light" : theme === "auto" ? "auto" : ""}`.trim()}>
      <Contours side="left" />
      <div className="tp-col">
        <div className="tp-inner">
          <Link href="/" className="tp-brand" aria-label={`${messages.brand}, home`}>
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <rect x="1" y="1" width="30" height="30" rx="6" />
              <path d="M8 10h10M13 10v13M20 23V14h2.5a3 3 0 0 1 0 6H20" />
            </svg>
            <span>{messages.brand}</span>
          </Link>
          <div className="tp-intro">
            <h1 className="tp-title">{title}</h1>
            {lead ? <p className="tp-lead">{lead}</p> : <div style={{ height: 24 }} />}
            {notices ? <div className="tp-notices">{notices}</div> : null}
            {children}
          </div>
          <div className="tp-footer">
            {footer ? (
              <Link href="/" className="tp-quiet">
                {messages.common.backToWebsite}
              </Link>
            ) : null}
            <button type="button" className="tp-quiet" onClick={toggle}>
              {light ? messages.common.themeToDark : messages.common.themeToLight}
            </button>
          </div>
        </div>
      </div>
      <Contours side="right" />
    </div>
  );
}
