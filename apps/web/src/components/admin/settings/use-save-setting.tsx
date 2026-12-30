"use client";

import type { ContrastWarning, SettingKey } from "@app/shared";
import { useState, type ReactNode } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { messages, type Problem } from "../../../lib/i18n/messages";
import { Notice } from "../../forms/notice";

interface SaveResult<V> {
  key: string;
  value: V;
  warnings: ContrastWarning[];
}

/**
 * Saves one setting through the API and keeps what the form needs to tell the Owner how it went.
 * `save` returns the saved (normalised) value, or null if it failed. What the Owner typed is never
 * thrown away on a failure (FR-ERR-01).
 */
export function useSaveSetting<V>(key: SettingKey) {
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const save = async (value: unknown): Promise<V | null> => {
    setPending(true);
    setSaved(false);
    setProblem(null);
    const result = await adminRequest<SaveResult<V>>("PUT", `/settings/${key}`, value);
    setPending(false);
    if (result.ok) {
      setSaved(true);
      return result.data.value;
    }
    if (result.status === 0) setProblem(messages.problems.network);
    else if (result.status === 403) setProblem(messages.settings.forbidden);
    else if (result.status === 401) setProblem(messages.problems.signedOut);
    else setProblem(messages.settings.saveFailed);
    return null;
  };

  /** Where the result is announced: success or the reason it failed. */
  const status: ReactNode = (
    <div aria-live="polite">
      {problem ? <Notice tone="error" problem={problem} /> : null}
      {saved ? <Notice tone="success" title={messages.settings.saved} /> : null}
    </div>
  );

  return { pending, save, status, clearSaved: () => setSaved(false) };
}
