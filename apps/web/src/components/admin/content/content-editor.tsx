"use client";

import { TITLE_LIMITS, slugSchema, type ContentType } from "@app/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { adminRequest, type AdminResult } from "../../../lib/api/admin-client";
import { contentTypeToParam, isoToNepalLocal, type ContentItem } from "../../../lib/content";
import { formatDateTime } from "../../../lib/format-date";
import { format, messages } from "../../../lib/i18n/messages";
import { Notice } from "../../forms/notice";
import { TextField } from "../../forms/text-field";
import { ConflictDialog, ScheduleDialog, TrashDialog, VersionsDialog } from "./editor-dialogs";
import { FIELD_EDITORS } from "./editors";
import { ProblemsPanel } from "./problems-panel";

const m = messages.content;
/** FR-CNT-08: the working copy is saved at least this often while something has changed. */
const AUTOSAVE_MAX_MS = 30_000;
/** A short pause after typing stops before an automatic save. */
const AUTOSAVE_QUIET_MS = 4_000;

export interface FieldsProps {
  content: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  errors: Record<string, string[]>;
  /** Saves at once with this content (for a change that must not wait, such as withdrawing permission). */
  saveNow: (next: Record<string, unknown>) => Promise<void>;
  /** The item being edited, for fields that need to know it (the Home page, a page's menu places). */
  item: { id: string; title: string; system: boolean; type: ContentType; slug: string };
}

type Save = "saved" | "unsaved" | "saving" | "failed";
type Failure = Extract<AdminResult<unknown>, { ok: false }>;

// FR-CNT-02..08, 10, 11, 13: the one editor frame every content type uses. The type's own fields
// are passed in as `Fields`. Nothing here decides a business rule: the API does, and this shows
// what it said.
export function ContentEditor({ initial }: { initial: ContentItem }) {
  const router = useRouter();
  const type = initial.type as ContentType;
  const [item, setItem] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [content, setContent] = useState(initial.content);
  const [save, setSave] = useState<Save>("saved");
  const [savedAt, setSavedAt] = useState<{ time: string; auto: boolean } | null>(null);
  const [problems, setProblems] = useState<Record<string, string[]> | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [dialog, setDialog] = useState<"schedule" | "trash" | "versions" | "conflict" | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false);

  // The latest values, for timers that must not see stale ones.
  const live = useRef({ item, title, slug, content, save });
  live.current = { item, title, slug, content, save };
  const inFlight = useRef(false);
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null);
  const max = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (quiet.current) clearTimeout(quiet.current);
    if (max.current) clearTimeout(max.current);
    quiet.current = null;
    max.current = null;
  };
  useEffect(() => clearTimers, []);

  const stamp = () => new Date().toISOString();
  const fail = (result: Failure): string =>
    result.status === 0
      ? m.network
      : result.status === 401
        ? m.signedOut
        : (result.message ?? m.actionFailedEditor.title);

  /** Sends the working copy. `auto` saves make no version; an explicit save does (FR-CNT-06, 08). */
  const flush = useCallback(
    async (
      auto: boolean,
      overrideRevision?: number,
      contentOverride?: Record<string, unknown>,
    ): Promise<ContentItem | null> => {
      if (inFlight.current) return null;
      clearTimers();
      const current = contentOverride
        ? { ...live.current, content: contentOverride }
        : live.current;
      const cleanTitle = current.title.trim();
      if (
        !cleanTitle ||
        [...cleanTitle].length > TITLE_LIMITS[type] ||
        !slugSchema.safeParse(current.slug).success
      ) {
        setSave("unsaved");
        if (!auto) setFieldErrors(validateTop(current.title, current.slug, type));
        return null;
      }
      inFlight.current = true;
      setSave("saving");
      const body: Record<string, unknown> = {
        revision: overrideRevision ?? current.item.revision,
        source: auto ? "autosave" : "save",
        content: current.content,
      };
      if (cleanTitle !== current.item.title) body["title"] = cleanTitle;
      if (current.slug !== current.item.slug) body["slug"] = current.slug;
      const result = await adminRequest<ContentItem>("PATCH", `/content/${current.item.id}`, body);
      inFlight.current = false;
      if (result.ok) {
        setItem(result.data);
        setFieldErrors({});
        setSave(
          live.current.title === current.title &&
            live.current.slug === current.slug &&
            live.current.content === current.content
            ? "saved"
            : "unsaved",
        );
        if (contentOverride) setSave("saved");
        setSavedAt({ time: formatDateTime(stamp()), auto });
        setMessage(null);
        return result.data;
      }
      if (result.code === "conflict") {
        setConflictRevision(Number(result.details?.["currentRevision"] ?? 0) || null);
        setDialog("conflict");
        setSave("unsaved");
      } else {
        setSave("failed");
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        if (!auto) setMessage({ tone: "error", text: fail(result) });
      }
      return null;
    },
    [type],
  );

  /** Called after every edit: a short pause, and never longer than 30 seconds, then save (FR-CNT-08). */
  const touched = () => {
    setSave("unsaved");
    setMessage(null);
    if (quiet.current) clearTimeout(quiet.current);
    quiet.current = setTimeout(() => void flush(true), AUTOSAVE_QUIET_MS);
    if (!max.current) max.current = setTimeout(() => void flush(true), AUTOSAVE_MAX_MS);
  };

  // Do not lose work by leaving with unsaved changes.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (live.current.save !== "saved") event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  /** Runs a lifecycle action on the saved copy: save first so what is published is what is on screen. */
  const act = async (path: string, extra: Record<string, unknown>, done: string) => {
    setWorking(true);
    setMessage(null);
    setProblems(null);
    let revision = live.current.item.revision;
    if (live.current.save !== "saved") {
      const savedItem = await flush(false);
      if (!savedItem) {
        setWorking(false);
        return false;
      }
      revision = savedItem.revision; // the screen has not re-drawn yet, so use the answer itself
    }
    const result = await adminRequest<ContentItem>(
      "POST",
      `/content/${live.current.item.id}/${path}`,
      {
        revision,
        ...extra,
      },
    );
    setWorking(false);
    if (result.ok) {
      setItem(result.data);
      setMessage({ tone: "success", text: done });
      return true;
    }
    if (result.code === "publish_blocked" && result.fieldErrors) setProblems(result.fieldErrors);
    else if (result.code === "conflict") {
      setConflictRevision(Number(result.details?.["currentRevision"] ?? 0) || null);
      setDialog("conflict");
    } else setMessage({ tone: "error", text: fail(result) });
    return false;
  };

  const reloadLatest = async () => {
    const result = await adminRequest<ContentItem>("GET", `/content/${item.id}`);
    if (!result.ok) return setMessage({ tone: "error", text: fail(result) });
    setItem(result.data);
    setTitle(result.data.title);
    setSlug(result.data.slug);
    setContent(result.data.content);
    setSave("saved");
    setDialog(null);
    router.refresh();
  };

  const keepMine = async () => {
    setDialog(null);
    await flush(false, conflictRevision ?? undefined);
  };

  const isLive = item.state === "PUBLISHED";
  const editable = item.state !== "TRASH";
  const status =
    save === "saving"
      ? m.statusSaving
      : save === "failed"
        ? m.statusRetry
        : save === "unsaved"
          ? m.statusUnsaved
          : savedAt
            ? format(savedAt.auto ? m.statusAuto : m.statusSaved, { time: savedAt.time })
            : "";

  return (
    <div className="tp-stack">
      <Link href={`/admin/content/${contentTypeToParam(type)}`} className="tp-textbtn">
        {m.back}
      </Link>

      <div className="tp-media-row" aria-live="polite">
        <strong>{format(m.stateLine, { state: m.states[item.state] ?? item.state })}</strong>
        {item.state === "SCHEDULED" && item.scheduledFor ? (
          <span className="tp-muted">
            {format(m.scheduledLine, { time: formatDateTime(item.scheduledFor) })}
          </span>
        ) : null}
        {isLive && item.hasDraftChanges ? <span className="tp-muted">{m.draftChanges}</span> : null}
      </div>

      <div className="tp-stack">
        <TextField
          label={m.titleField}
          value={title}
          disabled={!editable}
          maxLength={TITLE_LIMITS[type] + 20}
          onChange={(e) => {
            setTitle(e.target.value);
            touched();
          }}
          error={fieldErrors["title"] ? m.errTitle : undefined}
          autoComplete="off"
        />
        <TextField
          label={m.slugField}
          hint={isLive ? `${m.slugHint} ${m.slugChangeNote}` : m.slugHint}
          value={slug}
          disabled={!editable || type === "HOME_SECTION"}
          onChange={(e) => {
            setSlug(e.target.value.trim().toLowerCase());
            touched();
          }}
          error={fieldErrors["slug"] ? m.errSlug : undefined}
          autoComplete="off"
        />
      </div>

      {(FIELD_EDITORS[type] ?? (() => null))({
        content,
        onChange: (next) => {
          setContent(next);
          touched();
        },
        errors: fieldErrors,
        item: { id: item.id, title, system: item.system, type, slug },
        saveNow: async (next) => {
          setContent(next);
          const was = live.current.item.state;
          const savedItem = await flush(false, undefined, next);
          if (savedItem && was === "PUBLISHED" && savedItem.state !== "PUBLISHED") {
            setMessage({ tone: "success", text: m.unpublishedByChange });
          }
        },
      })}

      <div aria-live="polite" className="tp-stack">
        <p className="tp-muted">{status}</p>
        {message ? <Notice tone={message.tone} title={message.text} /> : null}
        {problems ? <ProblemsPanel problems={problems} /> : null}
      </div>

      {editable ? (
        <div className="tp-media-row">
          <button
            type="button"
            className="tp-btn"
            disabled={working || save === "saving"}
            onClick={() => void flush(false)}
          >
            {save === "saving" ? m.saving : m.save}
          </button>
          <Link
            className="tp-btn tp-btn--secondary"
            href={`/admin/content/${contentTypeToParam(type)}/${item.id}/preview`}
            target="_blank"
            rel="noopener"
          >
            {m.preview}
          </Link>
          {item.state !== "PUBLISHED" || item.hasDraftChanges ? (
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              disabled={working}
              onClick={() => void act("publish", {}, m.published)}
            >
              {working ? m.publishing : isLive ? m.publishChanges : m.publish}
            </button>
          ) : null}
          {item.state === "SCHEDULED" ? (
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              disabled={working}
              onClick={() => void act("unschedule", {}, m.unscheduled)}
            >
              {m.unschedule}
            </button>
          ) : (
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              disabled={working}
              onClick={() => setDialog("schedule")}
            >
              {m.schedule}
            </button>
          )}
          {isLive && !item.system ? (
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              disabled={working}
              onClick={() => void act("unpublish", {}, m.unpublished)}
            >
              {m.unpublish}
            </button>
          ) : null}
          <button
            type="button"
            className="tp-btn tp-btn--secondary"
            onClick={() => setDialog("versions")}
          >
            {m.versions}
          </button>
          {!item.system ? (
            <button
              type="button"
              className="tp-btn tp-btn--warning"
              disabled={working}
              onClick={() => setDialog("trash")}
            >
              {m.trash}
            </button>
          ) : null}
        </div>
      ) : null}

      {dialog === "schedule" ? (
        <ScheduleDialog
          initial={item.scheduledFor ? isoToNepalLocal(item.scheduledFor) : ""}
          onClose={() => setDialog(null)}
          onSchedule={async (iso) => {
            const ok = await act("schedule", { scheduledFor: iso }, m.scheduled);
            if (ok) setDialog(null);
            return ok;
          }}
          onPublishNow={async () => {
            setDialog(null);
            await act("publish", {}, m.published);
          }}
          problems={problems}
        />
      ) : null}
      {dialog === "trash" ? (
        <TrashDialog
          name={item.title}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const ok = await act("trash", {}, "");
            if (ok) router.replace(`/admin/content/${contentTypeToParam(type)}`);
            else setDialog(null);
          }}
        />
      ) : null}
      {dialog === "versions" ? (
        <VersionsDialog
          itemId={item.id}
          revision={item.revision}
          onClose={() => setDialog(null)}
          onRestored={(restored) => {
            setItem(restored);
            setTitle(restored.title);
            setContent(restored.content);
            setSave("saved");
            setDialog(null);
            setMessage({ tone: "success", text: m.versionRestored });
          }}
        />
      ) : null}
      {dialog === "conflict" ? (
        <ConflictDialog onReload={() => void reloadLatest()} onKeep={() => void keepMine()} />
      ) : null}
    </div>
  );
}

function validateTop(title: string, slug: string, type: ContentType): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const clean = title.trim();
  if (!clean || [...clean].length > TITLE_LIMITS[type]) out["title"] = ["invalid"];
  if (!slugSchema.safeParse(slug).success) out["slug"] = ["invalid"];
  return out;
}
