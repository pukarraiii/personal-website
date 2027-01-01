"use client";

import { TITLE_LIMITS, type ContentType } from "@app/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { CONTENT_PAGE_SIZE, contentTypeToParam, type ContentItem } from "../../../lib/content";
import { formatDateTime } from "../../../lib/format-date";
import { messages } from "../../../lib/i18n/messages";
import { Notice } from "../../forms/notice";
import { SelectField } from "../../forms/select-field";
import { TextField } from "../../forms/text-field";

const m = messages.content;

// FR-CNT-12, FR-SVM-01, FR-SVM-02: the list for one type. Search, state filter and sort run when
// asked; the order buttons work on the whole list, so they are offered only when nothing is filtered.
export function ContentList({
  type,
  initialItems,
}: {
  type: ContentType;
  initialItems: ContentItem[];
}) {
  const router = useRouter();
  const labels = m.types[type]!;
  const [items, setItems] = useState(initialItems);
  const [more, setMore] = useState(initialItems.length >= CONTENT_PAGE_SIZE);
  const [query, setQuery] = useState({ q: "", state: "", sort: "updated" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createFailed, setCreateFailed] = useState(false);

  const fetchPage = (next: typeof query, before?: string) => {
    const params = new URLSearchParams({ type, limit: String(CONTENT_PAGE_SIZE), sort: next.sort });
    if (next.q) params.set("q", next.q);
    if (next.state) params.set("state", next.state);
    if (before && next.sort === "updated") params.set("before", before);
    return adminRequest<{ items: ContentItem[] }>("GET", `/content?${params}`);
  };
  const visible = (list: ContentItem[], state: string) =>
    state === "TRASH" ? list : list.filter((i) => i.state !== "TRASH");

  const search = async (next: typeof query) => {
    setBusy(true);
    setFailed(false);
    const result = await fetchPage(next);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setQuery(next);
    setItems(visible(result.data.items, next.state));
    setMore(result.data.items.length >= CONTENT_PAGE_SIZE && next.sort === "updated");
  };

  const loadMore = async () => {
    const last = items[items.length - 1];
    if (!last) return;
    setBusy(true);
    const result = await fetchPage(query, last.updatedAt);
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setItems((current) => [...current, ...visible(result.data.items, query.state)]);
    setMore(result.data.items.length >= CONTENT_PAGE_SIZE);
  };

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    void search(query);
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) return setTitleError(m.titleRequired);
    if ([...clean].length > TITLE_LIMITS[type]) return setTitleError(m.tooLong);
    setCreating(true);
    setCreateFailed(false);
    const result = await adminRequest<ContentItem>("POST", "/content", {
      type,
      title: clean,
      content: {},
    });
    setCreating(false);
    if (!result.ok) return setCreateFailed(true);
    router.push(`/admin/content/${contentTypeToParam(type)}/${result.data.id}`);
  };

  const reload = async () => {
    await search(query);
  };

  const run = async (work: () => ReturnType<typeof adminRequest>, done: string) => {
    setNotice(null);
    const result = await work();
    if (result.ok) {
      setNotice({ tone: "success", text: done });
      await reload();
    } else {
      setNotice({ tone: "error", text: m.actionFailed.title });
    }
  };

  const canOrder = query.sort === "order" && query.q === "" && query.state === "" && !more;
  const move = (index: number, delta: -1 | 1) => {
    const ids = items.map((i) => i.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void run(() => adminRequest("POST", "/content/reorder", { type, ids }), m.moved);
  };

  return (
    <div className="tp-stack">
      {m.lead[type] ? (
        <p className="tp-muted" style={{ marginTop: -16 }}>
          {m.lead[type]}
        </p>
      ) : null}

      <form className="tp-stack" onSubmit={create} noValidate aria-labelledby="new-heading">
        <h2 id="new-heading" className="tp-subtitle">
          {m.newHeading}
        </h2>
        <TextField
          label={m.newTitleLabel}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleError(null);
          }}
          error={titleError ?? undefined}
          autoComplete="off"
        />
        {createFailed ? <Notice tone="error" problem={m.newFailed} /> : null}
        <div>
          <button
            type="submit"
            className="tp-btn"
            disabled={creating}
            aria-busy={creating || undefined}
          >
            {creating ? m.creating : m.newButton}
          </button>
        </div>
      </form>

      <form className="tp-filters" onSubmit={onSearch} role="search" aria-label={labels.many}>
        <TextField
          label={m.search}
          value={query.q}
          placeholder={m.searchPlaceholder}
          onChange={(e) => setQuery({ ...query, q: e.target.value })}
          autoComplete="off"
          maxLength={100}
        />
        <SelectField
          label={m.stateFilter}
          value={query.state}
          onChange={(e) => void search({ ...query, state: e.target.value })}
          options={[
            { value: "", label: m.allStates },
            ...Object.entries(m.states).map(([value, label]) => ({ value, label })),
          ]}
        />
        <SelectField
          label={m.sortLabel}
          value={query.sort}
          onChange={(e) => void search({ ...query, sort: e.target.value })}
          options={m.sorts}
        />
        <button type="submit" className="tp-btn tp-btn--secondary">
          {m.searchButton}
        </button>
      </form>

      <div aria-live="polite" className="tp-stack">
        {notice ? <Notice tone={notice.tone} title={notice.text} /> : null}
        {failed ? <Notice tone="error" problem={m.loadFailed} /> : null}
      </div>

      {items.length === 0 ? (
        <p className="tp-muted">
          {query.q || query.state ? m.emptySearch : `${m.empty} ${m.emptyCreate}`}
        </p>
      ) : (
        <>
          {query.sort === "order" && !canOrder ? <p className="tp-muted">{m.orderHint}</p> : null}
          <div style={{ overflowX: "auto" }}>
            <table className="tp-table">
              <caption className="tp-visually-hidden">{labels.many}</caption>
              <thead>
                <tr>
                  <th scope="col">{m.colTitle}</th>
                  <th scope="col">{m.colState}</th>
                  <th scope="col">{m.colChanged}</th>
                  <th scope="col">{m.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.id}>
                    <th scope="row">
                      <Link href={`/admin/content/${contentTypeToParam(type)}/${item.id}`}>
                        {item.title}
                      </Link>
                    </th>
                    <td>{m.states[item.state]}</td>
                    <td>{formatDateTime(item.updatedAt)}</td>
                    <td>
                      <div className="tp-media-row">
                        {item.state === "TRASH" ? (
                          <button
                            type="button"
                            className="tp-btn tp-btn--secondary tp-btn--small"
                            onClick={() =>
                              void run(
                                () =>
                                  adminRequest("POST", `/content/${item.id}/restore`, {
                                    revision: item.revision,
                                  }),
                                m.restored,
                              )
                            }
                          >
                            {m.restore}
                            <span className="tp-visually-hidden"> {item.title}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="tp-btn tp-btn--secondary tp-btn--small"
                              onClick={() =>
                                void run(
                                  () => adminRequest("POST", `/content/${item.id}/duplicate`),
                                  m.duplicated,
                                )
                              }
                            >
                              {m.duplicate}
                              <span className="tp-visually-hidden"> {item.title}</span>
                            </button>
                            {canOrder ? (
                              <>
                                <button
                                  type="button"
                                  className="tp-btn tp-btn--secondary tp-btn--small"
                                  disabled={index === 0}
                                  onClick={() => move(index, -1)}
                                >
                                  {m.moveUp}
                                  <span className="tp-visually-hidden"> {item.title}</span>
                                </button>
                                <button
                                  type="button"
                                  className="tp-btn tp-btn--secondary tp-btn--small"
                                  disabled={index === items.length - 1}
                                  onClick={() => move(index, 1)}
                                >
                                  {m.moveDown}
                                  <span className="tp-visually-hidden"> {item.title}</span>
                                </button>
                              </>
                            ) : null}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {more ? (
        <button
          type="button"
          className="tp-btn tp-btn--secondary"
          onClick={() => void loadMore()}
          disabled={busy}
        >
          {busy ? m.loading : m.loadMore}
        </button>
      ) : null}
    </div>
  );
}
