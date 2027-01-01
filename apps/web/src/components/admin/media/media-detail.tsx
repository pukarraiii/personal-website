"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { mediaDetailsSchema } from "@app/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { adminRequest, adminUpload } from "../../../lib/api/admin-client";
import { formatDateTime } from "../../../lib/format-date";
import { format, messages } from "../../../lib/i18n/messages";
import { displayName, formatBytes, type MediaItem, type MediaUsageRow } from "../../../lib/media";
import { CheckboxField } from "../../forms/checkbox-field";
import { Notice } from "../../forms/notice";
import { SubmitButton } from "../../forms/submit-button";
import { TextField } from "../../forms/text-field";
import { Modal } from "../modal";
import { refusalText } from "./refusal";

const m = messages.media;

const usageText = (u: MediaUsageRow) =>
  u.type === "content"
    ? format(m.usageContent, {
        type: messages.overview.types[u.contentType ?? ""] ?? u.contentType ?? "",
        label: u.label,
        state: (u.state ?? "").toLowerCase(),
      })
    : format(m.usageSetting, { label: u.label });

// FR-MED-07, 09: one item. Edit its details, see where it is used, replace the file, delete it.
export function MediaDetail({
  initialItem,
  initialUsages,
}: {
  initialItem: MediaItem;
  initialUsages: MediaUsageRow[];
}) {
  const router = useRouter();
  const [item, setItem] = useState(initialItem);
  const [usages, setUsages] = useState(initialUsages);
  const isPicture = item.kind !== "DOCUMENT";

  return (
    <div className="tp-stack">
      <Link href="/admin/media" className="tp-textbtn">
        {m.back}
      </Link>
      <div className="tp-media-detail">
        <div className="tp-stack">
          <div className="tp-media-preview">
            {item.kind === "DOCUMENT" ? (
              <a href={item.url} className="tp-textbtn" target="_blank" rel="noopener noreferrer">
                {item.originalName}
              </a>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- files come from the storage provider
              <img src={item.url} alt={item.decorative ? "" : (item.altText ?? "")} />
            )}
          </div>
          <dl className="tp-details">
            {[
              [m.fileName, item.originalName],
              [m.fileType, item.mimeType],
              [m.fileSize, formatBytes(item.bytes)],
              ...(item.width && item.height
                ? [
                    [
                      m.fileDimensions,
                      format(m.pixels, { w: String(item.width), h: String(item.height) }),
                    ],
                  ]
                : []),
              [m.addedOn, formatDateTime(item.createdAt)],
            ].map(([key, value]) => (
              <div key={key} className="tp-details__row">
                <dt className="tp-details__key">{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="tp-stack">
          <DetailsForm item={item} isPicture={isPicture} onSaved={setItem} />
        </div>
      </div>

      <section className="tp-section" aria-labelledby="usage-title">
        <h2 id="usage-title">{m.usageTitle}</h2>
        {usages.length === 0 ? (
          <p className="tp-muted">{m.usageNone}</p>
        ) : (
          <ul className="tp-list">
            {usages.map((u) => (
              <li key={`${u.type}-${u.id}`}>{usageText(u)}</li>
            ))}
          </ul>
        )}
      </section>

      <ReplaceSection
        item={item}
        onReplaced={(next) => {
          setItem(next);
          router.refresh();
        }}
      />
      <DeleteSection
        item={item}
        onBlocked={setUsages}
        onDeleted={() => router.replace("/admin/media")}
      />
    </div>
  );
}

function DetailsForm({
  item,
  isPicture,
  onSaved,
}: {
  item: MediaItem;
  isPicture: boolean;
  onSaved: (item: MediaItem) => void;
}) {
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<"idle" | "saved" | "failed">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(mediaDetailsSchema),
    defaultValues: {
      title: item.title ?? "",
      altText: item.altText ?? "",
      caption: item.caption ?? "",
      decorative: item.decorative,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setPending(true);
    setState("idle");
    setProblem(null);
    const result = await adminRequest<MediaItem>("PATCH", `/media/${item.id}`, values);
    setPending(false);
    if (!result.ok) {
      setState("failed");
      setProblem(refusalText(result));
      return;
    }
    onSaved(result.data);
    reset({
      title: result.data.title ?? "",
      altText: result.data.altText ?? "",
      caption: result.data.caption ?? "",
      decorative: result.data.decorative,
    });
    setState("saved");
  });

  const tooLong = (code?: string) => (code ? m.errTooLong : undefined);
  const clear = { onChange: () => setState("idle") };
  return (
    <section aria-labelledby="details-title">
      <h2 id="details-title" className="tp-subtitle" style={{ marginBottom: 16 }}>
        {m.detailsTitle}
      </h2>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        <TextField
          label={m.titleField}
          autoComplete="off"
          error={tooLong(errors.title?.message)}
          {...register("title", clear)}
        />
        {isPicture ? (
          <>
            <TextField
              label={m.altField}
              hint={m.altHint}
              autoComplete="off"
              error={tooLong(errors.altText?.message)}
              {...register("altText", clear)}
            />
            <CheckboxField label={m.decorativeField} {...register("decorative", clear)} />
          </>
        ) : null}
        <TextField
          label={m.captionField}
          autoComplete="off"
          error={tooLong(errors.caption?.message)}
          {...register("caption", clear)}
        />
        <div aria-live="polite">
          {state === "saved" ? <Notice tone="success" title={m.saved} /> : null}
          {state === "failed" ? (
            <Notice
              tone="error"
              problem={{ title: problem ?? m.saveFailed.title, detail: m.saveFailed.detail }}
            />
          ) : null}
        </div>
        <SubmitButton pending={pending} idle={m.save} busy={m.saving} />
      </form>
    </section>
  );
}

function ReplaceSection({
  item,
  onReplaced,
}: {
  item: MediaItem;
  onReplaced: (item: MediaItem) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const replace = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setPending(true);
    setMessage(null);
    const form = new FormData();
    form.append("file", file);
    const result = await adminUpload<MediaItem>(`/media/${item.id}/replace`, form);
    setPending(false);
    if (input.current) input.current.value = "";
    if (result.ok) {
      onReplaced(result.data);
      setMessage({ tone: "success", text: m.replaced });
    } else {
      setMessage({ tone: "error", text: refusalText(result) });
    }
  };

  return (
    <section className="tp-section" aria-labelledby="replace-title">
      <h2 id="replace-title">{m.replaceTitle}</h2>
      <p className="tp-lead-left">{m.replaceLead}</p>
      <input
        ref={input}
        type="file"
        className="tp-visually-hidden-input"
        aria-label={m.replaceInput}
        accept={
          item.kind === "DOCUMENT"
            ? "application/pdf"
            : "image/jpeg,image/png,image/webp,image/avif,image/gif,image/svg+xml"
        }
        disabled={pending}
        onChange={(e) => void replace(e.target.files)}
      />
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {pending ? <Notice tone="info" title={m.replacing} /> : null}
        {message ? <Notice tone={message.tone} title={message.text} /> : null}
      </div>
    </section>
  );
}

function DeleteSection({
  item,
  onBlocked,
  onDeleted,
}: {
  item: MediaItem;
  onBlocked: (usages: MediaUsageRow[]) => void;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [inUse, setInUse] = useState<MediaUsageRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  const remove = async () => {
    setPending(true);
    setFailed(false);
    const result = await adminRequest("DELETE", `/media/${item.id}`);
    setPending(false);
    if (result.ok) return onDeleted();
    setOpen(false);
    if (result.code === "in_use") {
      const usages = (result.details?.["usages"] as MediaUsageRow[] | undefined) ?? [];
      setInUse(usages);
      onBlocked(usages);
    } else {
      setFailed(true);
    }
  };

  return (
    <section className="tp-section" aria-labelledby="delete-title">
      <h2 id="delete-title">{m.deleteTitle}</h2>
      <p className="tp-lead-left">{m.deleteLead}</p>
      <div aria-live="polite" className="tp-stack">
        {inUse ? (
          <Notice tone="warning" title={m.inUseTitle}>
            <p>{m.inUseDetail}</p>
            <ul className="tp-list">
              {inUse.map((u) => (
                <li key={`${u.type}-${u.id}`}>{usageText(u)}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {failed ? <Notice tone="error" problem={m.deleteFailed} /> : null}
      </div>
      <button
        type="button"
        className="tp-btn tp-btn--warning"
        style={{ marginTop: 12 }}
        onClick={() => setOpen(true)}
      >
        {m.deleteButton}
      </button>
      {open ? (
        <Modal titleId="delete-title-dialog" onEscape={() => setOpen(false)}>
          <div>
            <h2 id="delete-title-dialog" className="tp-subtitle">
              {format(m.deleteConfirmTitle, { name: displayName(item) })}
            </h2>
            <p className="tp-muted" style={{ marginTop: 8 }}>
              {m.deleteConfirmDetail}
            </p>
          </div>
          <div className="tp-actions">
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              data-autofocus
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              {m.cancel}
            </button>
            <button
              type="button"
              className="tp-btn tp-btn--warning"
              onClick={() => void remove()}
              disabled={pending}
              aria-busy={pending || undefined}
            >
              {pending ? m.deleting : m.deleteConfirm}
            </button>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
