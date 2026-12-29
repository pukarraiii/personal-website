"use client";

import { useEffect } from "react";
import { ButtonControl } from "../../components/ui/button";

// System page (PGS). In this Next.js version the recovery callback is `retry`.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="ds-section">
      <div className="ds-container">
        <div className="ds-prose">
          <p className="ds-eyebrow">Something went wrong</p>
          <h1 className="t-h1 mt-4">The page could not be shown</h1>
          <p className="t-body-lg mt-4 text-text-2">
            This is a problem on our side, not yours. Try again, and if it keeps happening come back
            later.
          </p>
          <p className="mt-8">
            <ButtonControl onClick={() => retry()}>Try again</ButtonControl>
          </p>
        </div>
      </div>
    </section>
  );
}
