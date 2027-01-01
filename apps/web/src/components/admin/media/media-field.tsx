"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { messages } from "../../../lib/i18n/messages";
import { displayName, type MediaItem } from "../../../lib/media";
import { MediaPicker } from "./media-picker";
import { MediaThumb } from "./media-thumb";

const m = messages.media;

/** A form field that holds one library picture: shows it, lets the Owner change or remove it. */
export function MediaField({
  label,
  hint,
  value,
  error,
  onChange,
}: {
  label: string;
  hint: string;
  value: string | null;
  error?: string | undefined;
  onChange: (id: string | null) => void;
}) {
  const [item, setItem] = useState<MediaItem | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    if (!value) {
      setItem(null);
      return;
    }
    void adminRequest<{ item: MediaItem }>("GET", `/media/${value}`).then((r) => {
      if (live && r.ok) setItem(r.data.item);
    });
    return () => {
      live = false;
    };
  }, [value]);

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{label}</legend>
      <p className="tp-muted">{hint}</p>
      <div className="tp-media-row">
        {item ? (
          <>
            <MediaThumb item={item} />
            <strong>{displayName(item)}</strong>
          </>
        ) : (
          <span className="tp-muted">{value ? m.loading : m.pickedNone}</span>
        )}
      </div>
      {error ? <p className="field__error">{error}</p> : null}
      <div className="tp-media-row">
        <button
          type="button"
          className="tp-btn tp-btn--secondary tp-btn--small"
          onClick={() => setOpen(true)}
        >
          {m.pickChange}
        </button>
        {value ? (
          <button
            type="button"
            className="tp-btn tp-btn--secondary tp-btn--small"
            onClick={() => onChange(null)}
          >
            {m.pickRemove}
          </button>
        ) : null}
      </div>
      {open ? (
        <MediaPicker
          onClose={() => setOpen(false)}
          onPick={(picked) => {
            setOpen(false);
            onChange(picked.id);
          }}
        />
      ) : null}
    </fieldset>
  );
}
