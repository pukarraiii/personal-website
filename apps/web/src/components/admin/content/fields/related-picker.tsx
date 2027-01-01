"use client";

import type { ContentType } from "@app/shared";
import { useEffect, useState } from "react";
import { adminRequest } from "../../../../lib/api/admin-client";
import type { ContentItem } from "../../../../lib/content";
import { messages } from "../../../../lib/i18n/messages";

const m = messages.content;

/** Choose other items to link to (FR-SVM-04, FR-TST related): a checkbox for each existing item. */
export function RelatedPicker({
  legend,
  type,
  selected,
  onChange,
  max,
  error,
}: {
  legend: string;
  type: ContentType;
  selected: string[];
  onChange: (ids: string[]) => void;
  max: number;
  error?: string | undefined;
}) {
  const [items, setItems] = useState<ContentItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void adminRequest<{ items: ContentItem[] }>(
      "GET",
      `/content?type=${type}&sort=title&limit=100`,
    ).then((r) => {
      if (!live) return;
      if (r.ok) setItems(r.data.items.filter((i) => i.state !== "TRASH"));
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [type]);

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{legend}</legend>
      {failed ? <p className="field__error">{m.service.relatedLoadFailed}</p> : null}
      {items === null && !failed ? <p className="tp-muted">{m.loading}</p> : null}
      {items && items.length === 0 ? <p className="tp-muted">{m.service.relatedNone}</p> : null}
      {items?.map((item) => {
        const on = selected.includes(item.id);
        return (
          <label key={item.id} className="check" style={{ minHeight: 44, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={on}
              disabled={!on && selected.length >= max}
              onChange={() =>
                onChange(on ? selected.filter((id) => id !== item.id) : [...selected, item.id])
              }
            />
            <span>
              {item.title} <span className="tp-muted">({m.states[item.state]})</span>
            </span>
          </label>
        );
      })}
      {error ? <p className="field__error">{error}</p> : null}
    </fieldset>
  );
}
