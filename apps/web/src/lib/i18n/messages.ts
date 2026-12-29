// Message catalog (NFR-INT-05). English only in v1.0; keep every user-facing string here so Nepali
// can be added later. Strings that include a value use a {name} placeholder.
export interface Problem {
  title: string;
  detail?: string;
}

export const messages = {
  brand: "Tarakhuk Pukar",
  common: {
    required: "required",
    backToWebsite: "Back to the website",
    showPassword: "Show",
    hidePassword: "Hide",
    showPasswordLabel: "Show password",
    hidePasswordLabel: "Hide password",
    errorSummaryTitle: "There is a problem",
    tryAgain: "Try again",
    themeToLight: "Use light theme",
    themeToDark: "Use dark theme",
  },
  // Notices: a headline and, where it helps, one line saying what to do (admin sign-in design).
  problems: {
    network: {
      title: "The website could not be reached.",
      detail: "Check your connection and try again.",
    },
    serverStarting: {
      title: "The server is starting.",
      detail: "This can take about a minute. Keep this page open.",
    },
    // One message for a wrong e-mail or a wrong password, so neither is confirmed (FR-AUT-04).
    wrongDetails: {
      title: "The email or password is incorrect.",
      detail: "Check both and try again.",
    },
    locked: { title: "Too many failed sign-ins.", detail: "Try again later." },
    signedOut: { title: "You have signed out.", detail: "Sign in again to continue." },
    codeWrong: {
      title: "That code is not right or has expired.",
      detail: "Enter the newest code from the app.",
    },
    recoveryWrong: {
      title: "That recovery code is not right.",
      detail: "It may have been used already.",
    },
    passwordWrong: { title: "That password is not right.", detail: "Check it and try again." },
    signOutFailed: {
      title: "Sign-out was not confirmed. You may still be signed in.",
      detail: "Check your connection and try again.",
    },
    // Same answer whether or not the address has an account (FR-AUT-10).
    resetSent: {
      title: "Check your email.",
      detail:
        "If that address belongs to the owner, a link is on its way. It works once and expires in 30 minutes.",
    },
    resetLinkInvalid: {
      title: "This link is not valid or has expired.",
      detail: "Ask for a new one. Each link works once.",
    },
    passwordRejected: {
      title: "That password cannot be used.",
      detail: "Choose a different one. Avoid common passwords and your email name.",
    },
    resetTooMany: {
      title: "Too many tries.",
      detail: "Your password was not changed. Try again later.",
    },
    passwordChanged: {
      title: "Your password has been changed.",
      detail: "Sign in with your new password.",
    },
  },
  signIn: {
    title: "Sign in",
    lead: "This dashboard is for the owner of the website.",
    email: "Email",
    password: "Password",
    submit: "Sign in",
    submitting: "Signing in…",
    emailRequired: "Enter your email address.",
    emailInvalid: "Enter a full email address, such as name@example.com.",
    passwordRequired: "Enter your password.",
    forgot: "Forgot your password?",
  },
  forgot: {
    title: "Reset your password",
    lead: "Enter your email address and we will send a link to choose a new one.",
    email: "Email",
    submit: "Send reset link",
    submitting: "Sending…",
    emailRequired: "Enter your email address.",
    emailInvalid: "Enter a full email address, such as name@example.com.",
    back: "Back to sign in",
  },
  reset: {
    title: "Choose a new password",
    lead: "Use at least 12 characters. A phrase of several words works well.",
    password: "New password",
    repeat: "Repeat new password",
    submit: "Change password",
    submitting: "Saving…",
    tooShort: "Use at least 12 characters.",
    tooLong: "Use at most 128 characters.",
    required: "Enter a new password.",
    repeatRequired: "Repeat the new password.",
    mismatch: "The two passwords are not the same.",
    requestAnother: "Ask for a new link",
  },
  verify: {
    title: "Enter your code",
    lead: "Open your authenticator app and enter the 6-digit code for this site.",
    code: "Authenticator code",
    codeHint: "6 digits. The code changes every 30 seconds.",
    submit: "Continue",
    submitting: "Checking…",
    codeRequired: "Enter the 6-digit code.",
    codeInvalid: "The code must be 6 digits.",
    useRecovery: "Use a recovery code instead",
    useApp: "Use the authenticator app instead",
    recoveryTitle: "Use a recovery code",
    recoveryLead: "Enter one of the recovery codes you saved. Each code works once.",
    recoveryCode: "Recovery code",
    recoveryRequired: "Enter a recovery code.",
    recoveryInvalid: "Check the recovery code. It is longer than that.",
    startOver: "Start again",
  },
  setup: {
    title: "Set up your authenticator app",
    lead: "Signing in needs a code from an authenticator app as well as your password.",
    passwordStep: "Confirm your password to begin.",
    password: "Password",
    begin: "Continue",
    beginning: "Checking…",
    passwordRequired: "Enter your password.",
    scanTitle: "Add this site to your app",
    scanLead:
      "Scan the picture with your authenticator app. If you cannot scan it, type the key into the app instead.",
    qrAlt: "QR code for your authenticator app",
    keyLabel: "Setup key",
    confirmCode: "Code from the app",
    confirmHint: "Enter the 6-digit code the app now shows to finish.",
    confirm: "Turn on",
    confirming: "Turning on…",
    recoveryTitle: "Save your recovery codes",
    recoveryLead:
      "These codes let you sign in if you lose your phone. Each works once. They are shown only now, so store them somewhere safe and private.",
    recoveryAck: "I have saved my recovery codes",
    recoveryAckRequired: "Confirm that you have saved the codes to continue.",
    finish: "Go to the dashboard",
  },
  dashboard: {
    title: "Dashboard",
    signedInAs: "Signed in as {name}",
    placeholder: "Dashboard sections are added in later steps.",
    signOut: "Sign out",
    signingOut: "Signing out…",
  },
} as const;

export function format(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}
