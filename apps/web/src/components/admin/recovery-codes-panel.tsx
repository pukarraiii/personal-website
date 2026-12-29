"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { confirmPasswordSchema, type ConfirmPasswordInput } from "@app/shared";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages, type Problem } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { SubmitButton } from "../forms/submit-button";
import { TextField } from "../forms/text-field";
import { REAUTH_CODE, useReauth } from "./use-reauth";

const m = messages.account.codes;

// FR-AUT-04: recovery codes are replaceable. FR-AUT-15: that needs a recent sign-in.
export function RecoveryCodesPanel() {
  const reauth = useReauth("/admin/account");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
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
      const { data, error } = await authClient.twoFactor.generateBackupCodes({ password });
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
      setCodes(data?.backupCodes ?? []);
      reset();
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
      {codes ? (
        <div className="tp-stack" style={{ marginTop: 20 }} aria-live="polite">
          <h3 className="tp-subtitle">{m.newTitle}</h3>
          <p className="tp-muted">{m.newLead}</p>
          <ul className="recovery-codes">
            {codes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {reauth.dialog}
    </>
  );
}
