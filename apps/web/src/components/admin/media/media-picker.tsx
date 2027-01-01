"use client";

import { useEffect, useState } from "react";
import { messages } from "../../../lib/i18n/messages";
import { displayName, type MediaItem } from "../../../lib/media";
import { Modal } from "../modal";
import { Notice } from "../../forms/notice";
import { MediaSearch } from "./media-search";
import { MediaThumb } from "./media-thumb";
import { useMediaList } from "./use-media-list";

const m = messages.media;
const PICTURE_KINDS = m.kinds.filter((k) => k.value !== "DOCUMENT");

/**
 * Choose one picture from the library (built for the settings now and the content editors in
 * Phase 4). Pictures without alternative text are shown but cannot be chosen, so a page never
 * ends up unpublishable because of a pick made here (FR-MED-07).
 */
export function MediaPicker({
  onPick,
  onClose,
}: {
  onPick: (item: MediaItem) => void;
  onClose: () => void;
}) {
  const list = useMediaList([]);
  const [loading, setLoading] = useState(true);
  const { search } = list;

  // Load the first page once. The dialog (and its Close button) stays mounted throughout, so
  // keyboard focus is never lost while the list arrives.
  useEffect(() => {
    void search("", "").finally(() => setLoading(false));
  }, []);

  const pictures = list.items.filter((i) => i.kind !== "DOCUMENT");
  return (
    <Modal titleId="picker-title" onEscape={onClose} wide>
      <div>
        <h2 id="picker-title" className="tp-subtitle">
          {m.pickerTitle}
        </h2>
        <p className="tp-muted" style={{ marginTop: 8 }}>
          {m.pickerLead}
        </p>
      </div>
      <MediaSearch onSearch={(q, kind) => void list.search(q, kind)} kinds={PICTURE_KINDS} />
      {list.failed ? <Notice tone="error" problem={m.loadFailed} /> : null}
      {loading ? (
        <p className="tp-muted">{m.loading}</p>
      ) : pictures.length === 0 ? (
        <p className="tp-muted">{m.pickerNone}</p>
      ) : (
        <ul className="tp-media-grid">
          {pictures.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="tp-media-card"
                disabled={!item.readyForPublic}
                onClick={() => onPick(item)}
                aria-label={`${m.pick} ${displayName(item)}${item.readyForPublic ? "" : `. ${m.needsAlt}`}`}
              >
                <MediaThumb item={item} />
                <span className="tp-media-meta">
                  <strong>{displayName(item)}</strong>
                  {item.readyForPublic ? null : <span className="tp-muted">{m.needsAlt}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.more ? (
        <button
          type="button"
          className="tp-btn tp-btn--secondary"
          onClick={() => void list.loadMore()}
          disabled={list.busy}
        >
          {list.busy ? m.loading : m.loadMore}
        </button>
      ) : null}
      <div className="tp-actions">
        <button type="button" className="tp-btn tp-btn--secondary" data-autofocus onClick={onClose}>
          {m.pickerClose}
        </button>
      </div>
    </Modal>
  );
}
