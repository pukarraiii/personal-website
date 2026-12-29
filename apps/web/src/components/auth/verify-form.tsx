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
import { messages, type Problem } from "../../lib/i18n/messages";
import { withNext } from "../../lib/safe-next";
import { Notice } from "../forms/notice";
import { SubmitButton } from "../forms/submit-button";
import { TextField } from "../forms/text-field";
import { SlowNotice } from "./slow-notice";
import { useSlowNotice } from "./use-slow-notice";

const m = messages.verify;

export function VerifyForm({ next }: { next?: string | null }) {
  const [mode, setMode] = useState<"app" | "recovery">("app");
  return (
    <>
      {mode === "app" ? (
        <CodeForm key="app" next={next ?? null} />
      ) : (
        <RecoveryForm key="recovery" next={next ?? null} />
      )}
      <div className="tp-aside">
        <button
          type="button"
          className="tp-textbtn"
          onClick={() => setMode(mode === "app" ? "recovery" : "app")}
        >
          {mode === "app" ? m.useRecovery : m.useApp}
        </button>
      </div>
    </>
  );
}

function useResultHandler(next: string | null) {
  const router = useRouter();
  const [problem, setProblem] = useState<Problem | null>(null);
  return {
    problem,
    setProblem,
    done: () => {
      router.replace(next ?? "/admin");
      router.refresh();
    },
  };
}

function failureProblem(error: unknown, wrong: Problem): Problem {
  const { status } = describeFailure(error);
  if (status === 429) return messages.problems.locked;
  // 400/401: the code is wrong, or the short-lived pending sign-in ended (then "Start again" helps).
  if (status === 401 || status === 400) return wrong;
  return messages.problems.network;
}

function ProblemNotice({ problem, next }: { problem: Problem; next: string | null }) {
  return (
    <Notice tone={problem === messages.problems.locked ? "warning" : "error"} problem={problem}>
      <Link href={withNext("/sign-in", next)}>{m.startOver}</Link>
    </Notice>
  );
}

function CodeForm({ next }: { next: string | null }) {
  const { problem, setProblem, done } = useResultHandler(next);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthenticatorCodeInput>({ resolver: zodResolver(authenticatorCodeSchema) });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async ({ code }) => {
    setProblem(null);
    try {
      const { error } = await authClient.twoFactor.verifyTotp({ code });
      if (error) return setProblem(failureProblem(error, messages.problems.codeWrong));
      done();
    } catch {
      setProblem(messages.problems.network);
    }
  });

  const issue = errors.code?.message;
  return (
    <form className="tp-stack" onSubmit={onSubmit} noValidate>
      {problem ? <ProblemNotice problem={problem} next={next} /> : null}
      <TextField
        className="field--code"
        label={m.code}
        hint={m.codeHint}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        spellCheck={false}
        error={issue ? (issue === "required" ? m.codeRequired : m.codeInvalid) : undefined}
        {...register("code")}
      />
      <SlowNotice show={slow} />
      <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
    </form>
  );
}

function RecoveryForm({ next }: { next: string | null }) {
  const { problem, setProblem, done } = useResultHandler(next);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RecoveryCodeInput>({ resolver: zodResolver(recoveryCodeSchema) });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async ({ code }) => {
    setProblem(null);
    try {
      const { error } = await authClient.twoFactor.verifyBackupCode({ code });
      if (error) return setProblem(failureProblem(error, messages.problems.recoveryWrong));
      done();
    } catch {
      setProblem(messages.problems.network);
    }
  });

  return (
    <form className="tp-stack" onSubmit={onSubmit} noValidate>
      <p className="tp-muted">{m.recoveryLead}</p>
      {problem ? <ProblemNotice problem={problem} next={next} /> : null}
      <TextField
        label={m.recoveryCode}
        autoComplete="off"
        autoCapitalize="none"
        autoFocus
        spellCheck={false}
        error={errors.code ? m.recoveryInvalid : undefined}
        {...register("code")}
      />
      <SlowNotice show={slow} />
      <SubmitButton pending={isSubmitting} idle={m.submit} busy={m.submitting} />
    </form>
  );
}
