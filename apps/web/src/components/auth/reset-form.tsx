"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { newPasswordSchema, type NewPasswordInput } from "@app/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages, type Problem } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { SubmitButton } from "../forms/submit-button";
import { TextField } from "../forms/text-field";
import { SlowNotice } from "./slow-notice";
import { useSlowNotice } from "./use-slow-notice";

const m = messages.reset;

const passwordMessage: Record<string, string> = {
  required: m.required,
  too_short: m.tooShort,
  too_long: m.tooLong,
};

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [linkDead, setLinkDead] = useState(false);
  const {
    register,
    handleSubmit,
    resetField,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<NewPasswordInput>({ resolver: zodResolver(newPasswordSchema), mode: "onSubmit" });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const { error } = await authClient.resetPassword({ newPassword: values.password, token });
      if (error) {
        const failure = describeFailure(error);
        if (failure.status === 429) {
          setProblem(messages.problems.resetTooMany);
        } else if (failure.code === "INVALID_TOKEN") {
          setLinkDead(true);
        } else if (failure.status === 400) {
          // The API refused the password itself (too common, or contains the e-mail name).
          setProblem(messages.problems.passwordRejected);
          resetField("password");
          resetField("repeat");
          setFocus("password");
        } else {
          setProblem(messages.problems.network);
        }
        return;
      }
      // Reset never signs anyone in: the next step is a normal sign-in (FR-AUT-11).
      router.replace("/sign-in?reason=password-changed");
    } catch {
      setProblem(messages.problems.network);
    }
  });

  if (linkDead) {
    return (
      <div className="tp-stack">
        <Notice tone="error" problem={messages.problems.resetLinkInvalid} />
        <div className="tp-aside">
          <Link href="/forgot-password" className="tp-textbtn">
            {m.requestAnother}
          </Link>
        </div>
      </div>
    );
  }

  const passwordCode = errors.password?.message;
  const repeatCode = errors.repeat?.message;
  return (
    <form className="tp-stack" onSubmit={onSubmit} noValidate>
      {problem ? (
        <Notice
          tone={problem === messages.problems.resetTooMany ? "warning" : "error"}
          problem={problem}
        />
      ) : null}
      <TextField
        label={m.password}
        type="password"
        reveal
        autoComplete="new-password"
        error={passwordCode ? (passwordMessage[passwordCode] ?? m.required) : undefined}
        {...register("password")}
      />
      <TextField
        label={m.repeat}
        type="password"
        reveal
        autoComplete="new-password"
        error={repeatCode ? (repeatCode === "mismatch" ? m.mismatch : m.repeatRequired) : undefined}
        {...register("repeat")}
      />
      <SlowNotice show={slow} />
      <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
    </form>
  );
}
