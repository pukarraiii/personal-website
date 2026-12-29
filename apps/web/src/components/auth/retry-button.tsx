"use client";

import { useRouter } from "next/navigation";
import { messages } from "../../lib/i18n/messages";

// After "could not be reached": ask the server again (design: StatusScreen, "Try again").
export function RetryButton() {
  const router = useRouter();
  return (
    <button type="button" className="tp-btn" onClick={() => router.refresh()}>
      {messages.common.tryAgain}
    </button>
  );
}
