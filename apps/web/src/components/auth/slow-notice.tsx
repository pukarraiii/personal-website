import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";

/** Shown above the button after 5 s of waiting (free hosting sleeps). */
export function SlowNotice({ show }: { show: boolean }) {
  return show ? <Notice problem={messages.problems.serverStarting} /> : null;
}
