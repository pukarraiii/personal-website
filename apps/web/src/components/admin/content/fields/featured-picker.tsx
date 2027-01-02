"use client";

import type { ContentType } from "@app/shared";
import { useEffect, useState } from "react";
import { adminRequest } from "../../../../lib/api/admin-client";
import type { ContentItem } from "../../../../lib/content";
import { format, messages } from "../../../../lib/i18n/messages";
import { SelectField } from "../../../forms/select-field";

const h = messages.content.home;

/** Items of one type that are live or could be, for pickers and for the "will not appear" check. */
export function useItems(type: ContentType) {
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
  return { items, failed };
}

/**
 * FR-PGM-03, FR-HOM-05: choose items for the Home page and set their order. Chosen items are listed
 * in order with buttons to move or remove them; others are added from a list. Every button names
 * its item, and nothing needs dragging.
 */
export function FeaturedPicker({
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
  const { items, failed } = useItems(type);
  const [pick, setPick] = useState("");
  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  const available = (items ?? []).filter((i) => !selected.includes(i.id));
  const move = (index: number, delta: -1 | 1) => {
    const next = [...selected];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
  };

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{legend}</legend>
      <p className="field__hint">{format(h.featuredLead, { max: String(max) })}</p>
      {failed ? <p className="field__error">{h.featuredLoadFailed}</p> : null}
      {selected.length === 0 ? <p className="tp-muted">{h.featuredNone}</p> : null}
      <ol className="tp-repeat">
        {selected.map((id, index) => {
          const item = byId.get(id);
          const name = item?.title ?? id;
          return (
            <li key={id} className="tp-repeat__item">
              <div className="tp-stack">
                <p>
                  {name}
                  {item && item.state !== "PUBLISHED" ? (
                    <span className="tp-muted"> ({h.featuredUnpublished})</span>
                  ) : null}
                </p>
                <div className="tp-media-row">
                  <button
                    type="button"
                    className="tp-btn tp-btn--secondary tp-btn--small"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    {h.featuredMoveUp}
                    <span className="tp-visually-hidden"> {name}</span>
                  </button>
                  <button
                    type="button"
                    className="tp-btn tp-btn--secondary tp-btn--small"
                    disabled={index === selected.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    {h.featuredMoveDown}
                    <span className="tp-visually-hidden"> {name}</span>
                  </button>
                  <button
                    type="button"
                    className="tp-btn tp-btn--secondary tp-btn--small"
                    onClick={() => onChange(selected.filter((x) => x !== id))}
                  >
                    {h.featuredRemove}
                    <span className="tp-visually-hidden"> {name}</span>
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {selected.length < max && available.length > 0 ? (
        <div className="tp-filters">
          <SelectField
            label={`${h.featuredPick} (${legend})`}
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            options={[
              { value: "", label: h.featuredPick },
              ...available.map((i) => ({
                value: i.id,
                label: `${i.title} (${messages.content.states[i.state]})`,
              })),
            ]}
          />
          <button
            type="button"
            className="tp-btn tp-btn--secondary tp-btn--small"
            disabled={pick === ""}
            onClick={() => {
              onChange([...selected, pick]);
              setPick("");
            }}
          >
            {h.featuredAdd}
            <span className="tp-visually-hidden"> {legend}</span>
          </button>
        </div>
      ) : null}
      {error ? <p className="field__error">{error}</p> : null}
    </fieldset>
  );
}
