"use client";

import { forwardRef, useId, type ComponentProps } from "react";
import { Icon } from "./notice";

interface Props extends Omit<ComponentProps<"select">, "id"> {
  label: string;
  error?: string | undefined;
  options: readonly { value: string; label: string }[];
}

// Label above the control; the error (icon and words) is linked with aria-describedby.
export const SelectField = forwardRef<HTMLSelectElement, Props>(function SelectField(
  { label, error, options, ...select },
  ref,
) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={`field ${error ? "field--error" : ""}`.trim()}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        {...select}
        ref={ref}
        id={id}
        className="tp-select"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <p id={errorId} className="field__error">
          <Icon tone="error" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
});
