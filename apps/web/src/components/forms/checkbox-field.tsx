"use client";

import { forwardRef, useId, type ComponentProps, type ReactNode } from "react";

interface Props extends Omit<ComponentProps<"input">, "id" | "type"> {
  label: string;
  hint?: ReactNode;
}

// A 24 px box with its label beside it (design: touch targets of at least 44 px come from the row).
export const CheckboxField = forwardRef<HTMLInputElement, Props>(function CheckboxField(
  { label, hint, ...input },
  ref,
) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div>
      <label className="check" htmlFor={id} style={{ minHeight: 44, alignItems: "center" }}>
        <input
          {...input}
          ref={ref}
          id={id}
          type="checkbox"
          aria-describedby={hint ? hintId : undefined}
        />
        <span>{label}</span>
      </label>
      {hint ? (
        <p id={hintId} className="field__hint" style={{ marginLeft: 36 }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});
