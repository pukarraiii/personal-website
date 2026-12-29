"use client";

import { useEffect, useState } from "react";

const THEME_KEY = "tp-theme"; // a harmless display preference, never a credential

/**
 * First visit follows the device; after the owner picks one, that choice is kept.
 * Returns the class names for the `.tp` wrapper and the toggle.
 */
export function useTheme() {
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

  const className = theme === "light" ? "light" : theme === "auto" ? "auto" : "";
  return { className, light, toggle };
}
