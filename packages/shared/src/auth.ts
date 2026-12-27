import { z } from "zod";

// Input schemas for the sign-in screens. The API re-validates everything (FR-ACC-02); these exist so
// both sides agree on the shape. Sign-in deliberately does not repeat the password-length policy:
// it only needs a non-empty value, so the form never hints at the rules to someone guessing.

export const signInSchema = z
  .object({
    email: z.string().trim().min(1, "required").email("invalid").max(254),
    password: z.string().min(1, "required").max(128),
  })
  .strict();
export type SignInInput = z.infer<typeof signInSchema>;

/** FR-AUT-02: a time-based code from the authenticator app is six digits. */
export const authenticatorCodeSchema = z
  .object({
    code: z
      .string()
      .transform((value) => value.replace(/\s+/g, ""))
      .pipe(z.string().regex(/^\d{6}$/, "invalid")),
  })
  .strict();
export type AuthenticatorCodeInput = z.infer<typeof authenticatorCodeSchema>;

/** FR-AUT-03: recovery codes. Better Auth issues them as two groups joined by a hyphen. */
export const recoveryCodeSchema = z
  .object({
    code: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().min(6, "invalid").max(32, "invalid")),
  })
  .strict();
export type RecoveryCodeInput = z.infer<typeof recoveryCodeSchema>;

/** Setting up the authenticator asks for the current password again. */
export const confirmPasswordSchema = z
  .object({
    password: z.string().min(1, "required").max(128),
  })
  .strict();
export type ConfirmPasswordInput = z.infer<typeof confirmPasswordSchema>;
