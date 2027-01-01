"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { adminRequest, adminUpload } from "../../../lib/api/admin-client";
import { format, messages } from "../../../lib/i18n/messages";
import { displayName, type MediaItem, type StorageInfo } from "../../../lib/media";
import { Notice } from "../../forms/notice";
import { MediaSearch } from "./media-search";
import { MediaThumb } from "./media-thumb";
import { refusalText } from "./refusal";
import { StorageMeter } from "./storage-meter";
import { useMediaList } from "./use-media-list";

const m = messages.media;

// FR-MED-01, 09, 10: the library. The API checks and cleans every file; this shows how it went.
export function MediaLibrary({
  initialItems,
  initialStorage,
}: {
  initialItems: MediaItem[];
  initialStorage: StorageInfo;
}) {
  const list = useMediaList(initialItems);
  const [storage, setStorage] = useState(initialStorage);
  const [progress, setProgress] = useState<string | null>(null);
  const [results, setResults] = useState<{ tone: "success" | "error"; text: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const chosen = [...files];
    const outcome: { tone: "success" | "error"; text: string }[] = [];
    setResults([]);
    for (const [index, file] of chosen.entries()) {
      setProgress(
        format(m.uploading, {
          name: file.name,
          n: String(index + 1),
          total: String(chosen.length),
        }),
      );
      const form = new FormData();
      form.append("file", file);
      const result = await adminUpload<MediaItem>("/media", form);
      if (result.ok) {
        list.setItems((current) => [result.data, ...current]);
        outcome.push({ tone: "success", text: format(m.uploaded, { name: file.name }) });
      } else {
        outcome.push({
          tone: "error",
          text: format(m.refused, { name: file.name, reason: refusalText(result) }),
        });
      }
    }
    setProgress(null);
    setResults(outcome);
    if (input.current) input.current.value = "";
    const fresh = await adminRequest<StorageInfo>("GET", "/media/storage");
    if (fresh.ok) setStorage(fresh.data);
  };

  const searching = list.query.q !== "" || list.query.kind !== "";
  return (
    <div className="tp-stack">
      <p className="tp-muted" style={{ marginTop: -16 }}>
        {m.lead}
      </p>
      <div className="tp-media-top">
        <section aria-labelledby="upload-title" className="tp-stack">
          <h2 id="upload-title" className="tp-subtitle">
            {m.uploadTitle}
          </h2>
          <input
            ref={input}
            type="file"
            multiple
            className="tp-visually-hidden-input"
            aria-label={m.choose}
            aria-describedby="upload-help"
            accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/svg+xml,application/pdf"
            disabled={progress !== null}
            onChange={(e) => void upload(e.target.files)}
          />
          <p id="upload-help" className="tp-muted">
            {m.accepted} {m.uploadHelp}
          </p>
          <div aria-live="polite" className="tp-stack">
            {progress ? <Notice tone="info" title={progress} /> : null}
            {results.map((r) => (
              <Notice key={r.text} tone={r.tone} title={r.text} />
            ))}
          </div>
        </section>
        <StorageMeter storage={storage} />
      </div>

      <MediaSearch onSearch={(q, kind) => void list.search(q, kind)} />
      {list.failed ? <Notice tone="error" problem={m.loadFailed} /> : null}

      {list.items.length === 0 ? (
        <p className="tp-muted">{searching ? m.emptySearch : m.empty}</p>
      ) : (
        <ul className="tp-media-grid">
          {list.items.map((item) => (
            <li key={item.id}>
              <Link href={`/admin/media/${item.id}`} className="tp-media-card">
                <MediaThumb item={item} />
                <span className="tp-media-meta">
                  <strong>{displayName(item)}</strong>
                  <span className="tp-muted">{m.kindName[item.kind]}</span>
                  {item.kind !== "DOCUMENT" && !item.readyForPublic ? (
                    <span className="tp-muted">{m.needsAlt}</span>
                  ) : null}
                </span>
              </Link>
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
          aria-busy={list.busy || undefined}
        >
          {list.busy ? m.loading : m.loadMore}
        </button>
      ) : null}
    </div>
  );
}
