"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  authenticatorCodeSchema,
  recoveryCodeSchema,
  type AuthenticatorCodeInput,
  type RecoveryCodeInput,
} from "@app/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { TextField } from "../forms/text-field";
import { useSlowNotice } from "./use-slow-notice";

const m = messages.verify;

export function VerifyForm() {
  const [mode, setMode] = useState<"app" | "recovery">("app");
  return (
    <>
      {mode === "app" ? <CodeForm key="app" /> : <RecoveryForm key="recovery" />}
      <p className="auth__aside">
        <button
          type="button"
          className="link"
          onClick={() => setMode(mode === "app" ? "recovery" : "app")}
        >
          {mode === "app" ? m.useRecovery : m.useApp}
        </button>
      </p>
    </>
  );
}

function useResultHandler() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  return {
    formError,
    setFormError,
    done: () => {
      router.replace("/admin");
      router.refresh();
    },
  };
}

function failureText(error: unknown, wrong: string): string {
  const { status } = describeFailure(error);
  if (status === 429) return messages.signIn.locked;
  // The pending-sign-in cookie lasts a few minutes; after that the code step cannot continue.
  if (status === 401 || status === 400) return wrong;
  return messages.common.networkError;
}

function CodeForm() {
  const { formError, setFormError, done } = useResultHandler();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthenticatorCodeInput>({
    resolver: zodResolver(authenticatorCodeSchema),
  });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async ({ code }) => {
    setFormError(null);
    try {
      const { error } = await authClient.twoFactor.verifyTotp({ code });
      if (error) return setFormError(failureText(error, m.codeWrong));
      done();
    } catch {
      setFormError(messages.common.networkError);
    }
  });

  const problem = errors.code?.message;
  return (
    <form className="auth__form" onSubmit={onSubmit} noValidate>
      {formError ? (
        <Notice tone="error">
          {formError}{" "}
          <Link href="/sign-in" className="link">
            {m.startOver}
          </Link>
        </Notice>
      ) : null}
      <TextField
        className="field--code"
        label={m.code}
        hint={m.codeHint}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        spellCheck={false}
        error={problem ? (problem === "required" ? m.codeRequired : m.codeInvalid) : undefined}
        {...register("code")}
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

function RecoveryForm() {
  const { formError, setFormError, done } = useResultHandler();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RecoveryCodeInput>({ resolver: zodResolver(recoveryCodeSchema) });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async ({ code }) => {
    setFormError(null);
    try {
      const { error } = await authClient.twoFactor.verifyBackupCode({ code });
      if (error) return setFormError(failureText(error, m.recoveryWrong));
      done();
    } catch {
      setFormError(messages.common.networkError);
    }
  });

  const problem = errors.code?.message;
  return (
    <form className="auth__form" onSubmit={onSubmit} noValidate>
      <p className="auth__lead">{m.recoveryLead}</p>
      {formError ? (
        <Notice tone="error">
          {formError}{" "}
          <Link href="/sign-in" className="link">
            {m.startOver}
          </Link>
        </Notice>
      ) : null}
      <TextField
        label={m.recoveryCode}
        autoComplete="off"
        autoCapitalize="none"
        autoFocus
        spellCheck={false}
        error={problem ? m.recoveryInvalid : undefined}
        {...register("code")}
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
