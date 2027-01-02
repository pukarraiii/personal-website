"use client";

import { useEffect } from "react";
import { ButtonControl } from "../../components/ui/button";
import { messages } from "../../lib/i18n/messages";

const m = messages.site.error;

// System page (PGS). Shows no internal detail. In this Next.js version the recovery callback is `retry`.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="ds-section">
      <div className="ds-container">
        <div className="ds-prose">
          <p className="ds-eyebrow">{m.eyebrow}</p>
          <h1 className="t-h1 mt-4">{m.title}</h1>
          <p className="t-body-lg mt-4 text-text-2">{m.body}</p>
          <p className="mt-8">
            <ButtonControl onClick={() => retry()}>{m.retry}</ButtonControl>
          </p>
        </div>
      </div>
    </section>
  );
}
