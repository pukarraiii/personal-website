"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { changePasswordSchema, type ChangePasswordInput } from "@app/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { format, messages, type Problem } from "../../lib/i18n/messages";
import { SlowNotice } from "../auth/slow-notice";
import { useSlowNotice } from "../auth/use-slow-notice";
import { Notice } from "../forms/notice";
import { SubmitButton } from "../forms/submit-button";
import { TextField } from "../forms/text-field";
import { REAUTH_CODE, useReauth } from "./use-reauth";

const m = messages.account.changePassword;

// FR-AUT-05/12/15. The API decides; this only helps the owner fix a form quickly.
export function ChangePasswordForm() {
  const router = useRouter();
  const reauth = useReauth("/admin/account");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [apiError, setApiError] = useState<{ field: "current" | "password"; text: string } | null>(
    null,
  );
  const {
    register,
    handleSubmit,
    watch,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    mode: "onSubmit",
    shouldFocusError: true,
  });
  const slow = useSlowNotice(isSubmitting);
  const typed = [...(watch("password") ?? "")].length;

  const text = (field: FieldPath<ChangePasswordInput>): string | undefined => {
    if (apiError && apiError.field === field) return apiError.text;
    const code = errors[field]?.message;
    if (!code) return undefined;
    if (field === "current") return m.currentRequired;
    if (field === "repeat") return m.mismatch;
    if (code === "too_short") return format(m.tooShort, { count: String(typed) });
    if (code === "too_long") return format(m.tooLong, { count: String(typed) });
    if (code === "same") return m.same;
    return m.required;
  };

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    setApiError(null);
    try {
      const { error } = await authClient.changePassword({
        currentPassword: values.current,
        newPassword: values.password,
        revokeOtherSessions: true,
      });
      if (error) {
        const failure = describeFailure(error);
        if (failure.code === REAUTH_CODE) return reauth.ask();
        if (failure.status === 429) return setProblem(messages.problems.resetTooMany);
        if (failure.code === "INVALID_PASSWORD") {
          setApiError({ field: "current", text: m.currentWrong });
          resetField("current");
          return setFocus("current");
        }
        if (failure.status === 400) {
          setApiError({ field: "password", text: messages.problems.passwordRejected.title });
          return setFocus("password");
        }
        return setProblem(messages.problems.network);
      }
      // The password changed and every other device was signed out. Sign this one out too, as the
      // design says, so the new password is used at once.
      await authClient.signOut().catch(() => undefined);
      router.replace("/sign-in?reason=password-changed");
      router.refresh();
    } catch {
      // No answer: the result is unknown, so say so and keep what was typed.
      setProblem(messages.problems.passwordUnknown);
    }
  });

  const fields: { name: FieldPath<ChangePasswordInput>; label: string }[] = [
    { name: "current", label: m.current },
    { name: "password", label: m.next },
    { name: "repeat", label: m.repeat },
  ];
  const wrong = fields.filter((f) => text(f.name));

  return (
    <>
      <form onSubmit={onSubmit} className="tp-stack" noValidate>
        <div aria-live="polite">
          {wrong.length > 0 ? (
            <Notice
              tone="error"
              title={
                wrong.length === 1
                  ? m.summaryOne
                  : format(m.summaryMany, { count: String(wrong.length) })
              }
            >
              {wrong.map((f) => (
                <button
                  key={f.name}
                  type="button"
                  className="tp-summary-link"
                  onClick={() => setFocus(f.name)}
                >
                  {format(m.goto, { field: f.label, error: text(f.name) ?? "" })}
                </button>
              ))}
            </Notice>
          ) : null}
          {problem ? <Notice tone="error" problem={problem} /> : null}
        </div>
        {/* Lets password managers attach the new password to the right account. */}
        <input
          type="text"
          autoComplete="username"
          hidden
          readOnly
          aria-hidden="true"
          tabIndex={-1}
        />
        <TextField
          label={m.current}
          type="password"
          reveal
          autoComplete="current-password"
          error={text("current")}
          {...register("current", { onChange: () => setApiError(null) })}
        />
        <TextField
          label={m.next}
          type="password"
          reveal
          autoComplete="new-password"
          error={text("password")}
          hint={
            <span className="tp-help" style={{ marginTop: 0 }}>
              <span>{m.hint}</span>
              <span aria-live="off">
                {typed < 12 && typed > 0
                  ? format(m.countShort, { count: String(typed), missing: String(12 - typed) })
                  : format(m.count, { count: String(typed) })}
              </span>
            </span>
          }
          {...register("password", { onChange: () => setApiError(null) })}
        />
        <TextField
          label={m.repeat}
          type="password"
          reveal
          autoComplete="new-password"
          error={text("repeat")}
          {...register("repeat")}
        />
        <SlowNotice show={slow} />
        <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
      </form>
      {reauth.dialog}
    </>
  );
}
