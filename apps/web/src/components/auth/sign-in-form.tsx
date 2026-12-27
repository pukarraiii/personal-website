"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { signInSchema, type SignInInput } from "@app/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { TextField } from "../forms/text-field";
import { useSlowNotice } from "./use-slow-notice";

const m = messages.signIn;

const fieldMessage = {
  email: { required: m.emailRequired, invalid: m.emailInvalid },
  password: { required: m.passwordRequired, invalid: m.passwordRequired },
} as const;

export function SignInForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInInput>({ resolver: zodResolver(signInSchema), mode: "onSubmit" });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { data, error } = await authClient.signIn.email(values);
      if (error) {
        const failure = describeFailure(error);
        setFormError(failure.status === 429 ? m.locked : m.wrongDetails);
        return;
      }
      // With a second factor enrolled the API asks for a code first (FR-AUT-01).
      const next = (data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect
        ? "/sign-in/verify"
        : "/admin";
      router.replace(next);
      router.refresh();
    } catch {
      setFormError(messages.common.networkError);
    }
  });

  const pick = (field: "email" | "password") => {
    const code = errors[field]?.message;
    return code ? fieldMessage[field][code === "required" ? "required" : "invalid"] : undefined;
  };

  return (
    <form className="auth__form" onSubmit={onSubmit} noValidate>
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <TextField
        label={m.email}
        type="email"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        error={pick("email")}
        {...register("email")}
      />
      <TextField
        label={m.password}
        type="password"
        reveal
        autoComplete="current-password"
        error={pick("password")}
        {...register("password")}
      />
      {slow ? <p className="auth__wait">{messages.common.serverStarting}</p> : null}
      <button
        type="submit"
        className="ds-btn ds-btn--primary"
        aria-busy={isSubmitting || undefined}
        disabled={isSubmitting}
      >
        {isSubmitting ? m.submitting : m.submit}
      </button>
    </form>
  );
}
