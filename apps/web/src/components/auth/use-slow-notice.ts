"use client";

import { useEffect, useState } from "react";

/** After `ms` of waiting, report true so the screen can say the server is starting (free hosting sleeps). */
export function useSlowNotice(pending: boolean, ms = 5000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(timer);
  }, [pending, ms]);
  return slow;
}
