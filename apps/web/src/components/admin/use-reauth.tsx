"use client";

import { useState, type ReactNode } from "react";
import { ReauthDialog } from "./reauth-dialog";

/** A form that gets REAUTHENTICATION_REQUIRED calls ask(); `dialog` goes anywhere in its output. */
export function useReauth(returnTo: string): { dialog: ReactNode; ask: () => void } {
  const [open, setOpen] = useState(false);
  return {
    ask: () => setOpen(true),
    dialog: open ? <ReauthDialog returnTo={returnTo} onCancel={() => setOpen(false)} /> : null,
  };
}

export const REAUTH_CODE = "REAUTHENTICATION_REQUIRED";
