import { messages } from "../../../lib/i18n/messages";

/** The words for the first reason a field was refused (shown under the field). */
export function problemText(codes: string[] | undefined): string | undefined {
  const code = codes?.[0];
  if (!code) return undefined;
  return messages.content.problemCodes[code]
    ? `This ${messages.content.problemCodes[code]}`
    : messages.content.problemFallback;
}
