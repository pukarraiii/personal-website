import { messages } from "../../../lib/i18n/messages";
import { Notice } from "../../forms/notice";

const m = messages.content;

/** Turns a field path such as "content.hero.image[0]" into the words the Owner sees. */
export function fieldLabel(path: string): string {
  const base = path.replace(/\[\d+\]/g, "").replace(/\.mediaId$/, "");
  return m.fieldLabels[base] ?? m.fieldLabels[path] ?? base.replace(/^content\./, "");
}

// FR-CNT-10: publishing was refused; this says which field and why, in words (never only colour).
export function ProblemsPanel({ problems }: { problems: Record<string, string[]> }) {
  return (
    <Notice tone="error" title={m.problemsTitle}>
      <p>{m.problemsLead}</p>
      <ul className="tp-list">
        {Object.entries(problems).flatMap(([field, codes]) =>
          [...new Set(codes)].map((code) => (
            <li key={`${field}-${code}`}>
              {fieldLabel(field)} {m.problemCodes[code] ?? m.problemFallback}
            </li>
          )),
        )}
      </ul>
    </Notice>
  );
}
