"use client";

import type { ReactNode } from "react";
import { format, messages } from "../../../../lib/i18n/messages";

const m = messages.content.list;

/**
 * A list the Owner builds item by item: add, remove, and reorder with buttons (keyboard and
 * touch friendly; no dragging needed). `render` draws one item's fields; every button names its item.
 */
export function RepeatingList<T>({
  legend,
  itemLabel,
  items,
  onChange,
  blank,
  max,
  render,
}: {
  legend: string;
  itemLabel: string;
  items: T[];
  onChange: (items: T[]) => void;
  blank: () => T;
  max: number;
  render: (item: T, update: (next: T) => void, index: number) => ReactNode;
}) {
  const move = (index: number, delta: -1 | 1) => {
    const next = [...items];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next);
  };
  const name = (index: number) => format(m.item, { label: itemLabel, n: String(index + 1) });
  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{legend}</legend>
      {items.length === 0 ? <p className="tp-muted">{m.empty}</p> : null}
      <ol className="tp-repeat">
        {items.map((item, index) => (
          <li key={index} className="tp-repeat__item">
            <div className="tp-stack">
              {render(
                item,
                (next) => onChange(items.map((old, i) => (i === index ? next : old))),
                index,
              )}
              <div className="tp-media-row">
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--small"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  {m.moveUp}
                  <span className="tp-visually-hidden"> {name(index)}</span>
                </button>
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--small"
                  disabled={index === items.length - 1}
                  onClick={() => move(index, 1)}
                >
                  {m.moveDown}
                  <span className="tp-visually-hidden"> {name(index)}</span>
                </button>
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--small"
                  onClick={() => onChange(items.filter((_, i) => i !== index))}
                >
                  {m.remove}
                  <span className="tp-visually-hidden"> {name(index)}</span>
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div>
        <button
          type="button"
          className="tp-btn tp-btn--secondary tp-btn--small"
          disabled={items.length >= max}
          onClick={() => onChange([...items, blank()])}
        >
          {m.add}
          <span className="tp-visually-hidden"> {itemLabel}</span>
        </button>
      </div>
    </fieldset>
  );
}
