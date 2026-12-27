import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";

interface CommonProps {
  variant?: Variant;
  children: ReactNode;
}

/** A link styled as a button (navigation). Use ButtonControl for actions. */
export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: CommonProps & ComponentProps<typeof Link>) {
  return <Link {...props} className={`ds-btn ds-btn--${variant} ${className}`.trim()} />;
}

/** A real <button> for actions. Disabled uses aria-disabled so it stays focusable and explainable. */
export function ButtonControl({
  variant = "primary",
  className = "",
  disabled,
  onClick,
  ...props
}: CommonProps & Omit<ComponentProps<"button">, "disabled"> & { disabled?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      aria-disabled={disabled || undefined}
      onClick={disabled ? (e) => e.preventDefault() : onClick}
      className={`ds-btn ds-btn--${variant} ${className}`.trim()}
    />
  );
}
