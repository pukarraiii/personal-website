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
    signOutFailed: { title: "You could not be signed out.", detail: "Try again." },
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
    forgotUnavailable: "Password reset is not available yet.",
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
