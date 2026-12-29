"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { confirmPasswordSchema, type ConfirmPasswordInput } from "@app/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages, type Problem } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { SubmitButton } from "../forms/submit-button";
import { TextField } from "../forms/text-field";
import { REAUTH_CODE, useReauth } from "./use-reauth";

const m = messages.account.authenticator;

// Replace the authenticator app: turn the current one off, then set up the new one straight away
// (FR-AUT-15). Admin access stays closed until the new app is confirmed (FR-AUT-01).
export function AuthenticatorPanel() {
  const router = useRouter();
  const reauth = useReauth("/admin/account");
  const [problem, setProblem] = useState<Problem | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ConfirmPasswordInput>({ resolver: zodResolver(confirmPasswordSchema) });

  const onSubmit = handleSubmit(async ({ password }) => {
    setProblem(null);
    try {
      const { error } = await authClient.twoFactor.disable({ password });
      if (error) {
        const failure = describeFailure(error);
        if (failure.code === REAUTH_CODE) return reauth.ask();
        if (failure.status === 400 || failure.status === 401) {
          setProblem(messages.problems.passwordWrong);
          reset();
          return setFocus("password");
        }
        return setProblem(
          failure.status === 429 ? messages.problems.resetTooMany : messages.problems.network,
        );
      }
      router.replace("/setup-authenticator");
      router.refresh();
    } catch {
      setProblem(messages.problems.network);
    }
  });

  return (
    <>
      <form onSubmit={onSubmit} className="tp-stack" noValidate>
        {problem ? <Notice tone="error" problem={problem} /> : null}
        <TextField
          label={m.password}
          type="password"
          reveal
          autoComplete="current-password"
          error={errors.password ? messages.setup.passwordRequired : undefined}
          {...register("password")}
        />
        <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
      </form>
      {reauth.dialog}
    </>
  );
}
