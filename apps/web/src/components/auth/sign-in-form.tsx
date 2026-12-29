"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { signInSchema, type SignInInput } from "@app/shared";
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

const m = messages.signIn;

const fieldMessage = {
  email: { required: m.emailRequired, invalid: m.emailInvalid },
  password: { required: m.passwordRequired, invalid: m.passwordRequired },
} as const;

export function SignInForm() {
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [help, setHelp] = useState(false);
  const {
    register,
    handleSubmit,
    resetField,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<SignInInput>({ resolver: zodResolver(signInSchema), mode: "onSubmit" });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const { data, error } = await authClient.signIn.email(values);
      if (error) {
        const failure = describeFailure(error);
        if (failure.status === 429) {
          setProblem(messages.problems.locked);
        } else {
          // Only wrong details clear the password; the typed e-mail stays.
          setProblem(messages.problems.wrongDetails);
          resetField("password");
          setFocus("password");
        }
        return;
      }
      // With a second factor enrolled the API asks for a code first (FR-AUT-01).
      const next = (data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect
        ? "/sign-in/verify"
        : "/admin";
      router.replace(next);
      router.refresh();
    } catch {
      // No answer: keep both fields so the owner can just try again.
      setProblem(messages.problems.network);
    }
  });

  const pick = (field: "email" | "password") => {
    const code = errors[field]?.message;
    return code ? fieldMessage[field][code === "required" ? "required" : "invalid"] : undefined;
  };

  return (
    <>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        {problem ? (
          <Notice
            tone={problem === messages.problems.locked ? "warning" : "error"}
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
        <SlowNotice show={slow} />
        <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
      </form>
      <div className="tp-aside">
        <button
          type="button"
          className="tp-textbtn"
          aria-expanded={help}
          aria-controls="forgot-help"
          onClick={() => setHelp((v) => !v)}
        >
          {m.forgot}
        </button>
        {help ? (
          <p id="forgot-help" className="tp-muted" style={{ marginTop: 4 }}>
            {m.forgotUnavailable}
          </p>
        ) : null}
      </div>
    </>
  );
}
