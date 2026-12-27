"use client";

import { forwardRef, useId, useState, type ComponentProps, type ReactNode } from "react";
import { messages } from "../../lib/i18n/messages";

interface FieldProps extends Omit<ComponentProps<"input">, "id"> {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  /** Adds a Show / Hide button (passwords). */
  reveal?: boolean;
}

// Label above the control, error and hint linked with aria-describedby, error stated in words
// (not colour alone). Required fields say so in the label text, not only by an asterisk.
export const TextField = forwardRef<HTMLInputElement, FieldProps>(function TextField(
  { label, error, hint, reveal, type = "text", className = "", ...input },
  ref,
) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <div className={`field ${error ? "field--error" : ""} ${className}`.trim()}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="field__control">
        <input
          {...input}
          ref={ref}
          id={id}
          type={reveal && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
        />
        {reveal ? (
          <button
            type="button"
            className="field__action"
            aria-pressed={shown}
            aria-label={
              shown ? messages.common.hidePasswordLabel : messages.common.showPasswordLabel
            }
            onClick={() => setShown((v) => !v)}
          >
            {shown ? messages.common.hidePassword : messages.common.showPassword}
          </button>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="field__error">
          <span aria-hidden="true">⚠</span> {error}
        </p>
      ) : null}
    </div>
  );
});
