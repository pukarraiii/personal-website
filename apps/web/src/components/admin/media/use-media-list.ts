"use client";

import { useCallback, useState } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { MEDIA_PAGE_SIZE, type MediaItem } from "../../../lib/media";

/** The library's list with search, filter and "show more" (paging by time, newest first). */
export function useMediaList(initial: MediaItem[], fixedKind?: string) {
  const [items, setItems] = useState(initial);
  const [more, setMore] = useState(initial.length >= MEDIA_PAGE_SIZE);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState({ q: "", kind: "" });

  const fetchPage = useCallback(
    async (q: string, kind: string, before?: string) => {
      const params = new URLSearchParams({ limit: String(MEDIA_PAGE_SIZE) });
      if (q) params.set("q", q);
      const k = fixedKind ?? kind;
      if (k) params.set("kind", k);
      if (before) params.set("before", before);
      return adminRequest<{ items: MediaItem[] }>("GET", `/media?${params}`);
    },
    [fixedKind],
  );

  const search = async (q: string, kind: string) => {
    setBusy(true);
    setFailed(false);
    const result = await fetchPage(q, kind);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setQuery({ q, kind });
    setItems(result.data.items);
    setMore(result.data.items.length >= MEDIA_PAGE_SIZE);
  };

  const loadMore = async () => {
    const last = items[items.length - 1];
    if (!last) return;
    setBusy(true);
    setFailed(false);
    const result = await fetchPage(query.q, query.kind, last.createdAt);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setItems((current) => [...current, ...result.data.items]);
    setMore(result.data.items.length >= MEDIA_PAGE_SIZE);
  };

  return { items, setItems, more, busy, failed, query, search, loadMore };
}
