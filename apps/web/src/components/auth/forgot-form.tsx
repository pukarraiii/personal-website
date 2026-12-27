"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@app/shared";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages, type Problem } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { SubmitButton } from "../forms/submit-button";
import { TextField } from "../forms/text-field";
import { SlowNotice } from "./slow-notice";
import { useSlowNotice } from "./use-slow-notice";

const m = messages.forgot;

// FR-AUT-10/11: the answer is the same whether or not the address has an account.
export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onSubmit",
  });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const { error } = await authClient.requestPasswordReset({
        email: values.email,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setProblem(
          describeFailure(error).status === 429
            ? messages.problems.resetTooMany
            : messages.problems.network,
        );
        return;
      }
      setSent(true);
    } catch {
      setProblem(messages.problems.network);
    }
  });

  if (sent) {
    return (
      <div className="tp-stack">
        <Notice tone="success" problem={messages.problems.resetSent} />
        <div className="tp-aside">
          <Link href="/sign-in" className="tp-textbtn">
            {m.back}
          </Link>
        </div>
      </div>
    );
  }

  const code = errors.email?.message;
  return (
    <>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        {problem ? (
          <Notice
            tone={problem === messages.problems.resetTooMany ? "warning" : "error"}
            problem={problem}
          />
        ) : null}
        <TextField
          label={m.email}
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          error={code ? (code === "required" ? m.emailRequired : m.emailInvalid) : undefined}
          {...register("email")}
        />
        <SlowNotice show={slow} />
        <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
      </form>
      <div className="tp-aside">
        <Link href="/sign-in" className="tp-textbtn">
          {m.back}
        </Link>
      </div>
    </>
  );
}
