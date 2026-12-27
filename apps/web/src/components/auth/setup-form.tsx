"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  authenticatorCodeSchema,
  confirmPasswordSchema,
  type AuthenticatorCodeInput,
  type ConfirmPasswordInput,
} from "@app/shared";
import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { authClient, describeFailure } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { TextField } from "../forms/text-field";
import { useSlowNotice } from "./use-slow-notice";

const m = messages.setup;

interface Enrolment {
  totpURI: string;
  backupCodes: string[];
}

type Step =
  | { name: "password" }
  | { name: "scan"; enrolment: Enrolment }
  | { name: "codes"; codes: string[] };

/** FR-AUT-01/02/03: enrol the authenticator app, then show the recovery codes once. */
export function SetupForm() {
  const [step, setStep] = useState<Step>({ name: "password" });
  if (step.name === "password") {
    return <PasswordStep onDone={(enrolment) => setStep({ name: "scan", enrolment })} />;
  }
  if (step.name === "scan") {
    const { backupCodes } = step.enrolment;
    return (
      <ScanStep
        enrolment={step.enrolment}
        onDone={() => setStep({ name: "codes", codes: backupCodes })}
      />
    );
  }
  return <CodesStep codes={step.codes} />;
}

function PasswordStep({ onDone }: { onDone: (e: Enrolment) => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ConfirmPasswordInput>({ resolver: zodResolver(confirmPasswordSchema) });
  const slow = useSlowNotice(isSubmitting);

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      const { data, error } = await authClient.twoFactor.enable({ password });
      if (error || !data) {
        const { status } = describeFailure(error);
        return setFormError(
          status === 400 || status === 401 ? m.passwordWrong : messages.common.networkError,
        );
      }
      // The API sets up an authenticator app (never e-mail codes), so a totp answer is expected.
      if (data.method !== "totp") return setFormError(messages.common.networkError);
      onDone({ totpURI: data.totpURI, backupCodes: data.backupCodes });
    } catch {
      setFormError(messages.common.networkError);
    }
  });

  return (
    <form className="auth__form" onSubmit={onSubmit} noValidate>
      <p className="auth__lead">{m.passwordStep}</p>
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <TextField
        label={m.password}
        type="password"
        reveal
        autoComplete="current-password"
        error={errors.password ? m.passwordRequired : undefined}
        {...register("password")}
      />
      {slow ? <p className="auth__wait">{messages.common.serverStarting}</p> : null}
      <button
        type="submit"
        className="ds-btn ds-btn--primary"
        aria-busy={isSubmitting || undefined}
        disabled={isSubmitting}
      >
        {isSubmitting ? m.beginning : m.begin}
      </button>
    </form>
  );
}

function secretFrom(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function ScanStep({ enrolment, onDone }: { enrolment: Enrolment; onDone: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthenticatorCodeInput>({ resolver: zodResolver(authenticatorCodeSchema) });
  const slow = useSlowNotice(isSubmitting);

  // Drawn in the browser so the secret never goes to any other service.
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(enrolment.totpURI, { margin: 1, width: 192, errorCorrectionLevel: "M" })
      .then((url) => !cancelled && setQr(url))
      .catch(() => !cancelled && setQr(null));
    return () => {
      cancelled = true;
    };
  }, [enrolment.totpURI]);

  const onSubmit = handleSubmit(async ({ code }) => {
    setFormError(null);
    try {
      const { error } = await authClient.twoFactor.verifyTotp({ code });
      if (error) {
        const { status } = describeFailure(error);
        return setFormError(
          status === 400 || status === 401 ? m.codeWrong : messages.common.networkError,
        );
      }
      onDone();
    } catch {
      setFormError(messages.common.networkError);
    }
  });

  const key = secretFrom(enrolment.totpURI);
  return (
    <form className="auth__form" onSubmit={onSubmit} noValidate>
      <h2 className="t-h2">{m.scanTitle}</h2>
      <p className="auth__lead">{m.scanLead}</p>
      {qr ? (
        <div className="qr">
          {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL generated in the browser */}
          <img src={qr} alt={m.qrAlt} width={192} height={192} />
        </div>
      ) : null}
      {key ? (
        <div>
          <p className="field__label">{m.keyLabel}</p>
          <p className="setup-key">{key}</p>
        </div>
      ) : null}
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <TextField
        className="field--code"
        label={m.confirmCode}
        hint={m.confirmHint}
        inputMode="numeric"
        autoComplete="one-time-code"
        spellCheck={false}
        error={errors.code ? messages.verify.codeInvalid : undefined}
        {...register("code")}
      />
      {slow ? <p className="auth__wait">{messages.common.serverStarting}</p> : null}
      <button
        type="submit"
        className="ds-btn ds-btn--primary"
        aria-busy={isSubmitting || undefined}
        disabled={isSubmitting}
      >
        {isSubmitting ? m.confirming : m.confirm}
      </button>
    </form>
  );
}

function CodesStep({ codes }: { codes: string[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [showError, setShowError] = useState(false);

  const finish = () => {
    if (!saved) return setShowError(true);
    router.replace("/admin");
    router.refresh();
  };

  return (
    <div className="auth__form">
      <h2 className="t-h2">{m.recoveryTitle}</h2>
      <p className="auth__lead">{m.recoveryLead}</p>
      <ul className="recovery-codes">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <label className="check">
        <input
          type="checkbox"
          checked={saved}
          aria-describedby={showError ? "ack-error" : undefined}
          onChange={(e) => {
            setSaved(e.target.checked);
            setShowError(false);
          }}
        />
        <span>{m.recoveryAck}</span>
      </label>
      {showError ? (
        <p id="ack-error" className="field__error" role="alert">
          <span aria-hidden="true">⚠</span> {m.recoveryAckRequired}
        </p>
      ) : null}
      <button type="button" className="ds-btn ds-btn--primary" onClick={finish}>
        {m.finish}
      </button>
    </div>
  );
}
