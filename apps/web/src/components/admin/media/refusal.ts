import type { AdminResult } from "../../../lib/api/admin-client";
import { messages } from "../../../lib/i18n/messages";

const m = messages.media;

/** Plain words for a failed media call: the API's own message first, then ours, then a general one. */
export function refusalText(result: Extract<AdminResult<unknown>, { ok: false }>): string {
  if (result.status === 0) return m.network;
  if (result.status === 401) return m.signedOut;
  if (result.message) return result.message;
  return (result.code && m.codes[result.code]) || m.saveFailed.title;
}
