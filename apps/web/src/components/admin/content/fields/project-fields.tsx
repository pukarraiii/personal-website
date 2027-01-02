"use client";

import type { RichDoc } from "@app/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { adminRequest } from "../../../../lib/api/admin-client";
import { messages } from "../../../../lib/i18n/messages";
import type { MediaItem } from "../../../../lib/media";
import type { TaxonomyRow } from "../../../../lib/taxonomy";
import { CheckboxField } from "../../../forms/checkbox-field";
import { TextField } from "../../../forms/text-field";
import { MediaField } from "../../media/media-field";
import { MediaPicker } from "../../media/media-picker";
import type { FieldsProps } from "../content-editor";
import { problemText } from "../problem-text";
import { RichTextEditor } from "../rich-text-editor";
import { RelatedPicker } from "./related-picker";
import { RepeatingList } from "./repeating-list";

const m = messages.content;
const p = m.project;

type Cover = { mediaId: string; focalX: number; focalY: number };
type Shot = { mediaId: string; caption?: string | null };
type Link = { label: string; url: string };
const httpsOnly = (v: string) => v.trim() === "" || /^https:\/\/\S+$/.test(v.trim());

/** Categories or tags as checkboxes, with a way to add a new one and choose it at once. */
function TaxonomyChoice({
  kind,
  legend,
  hint,
  newLabel,
  selected,
  onChange,
  max,
  error,
}: {
  kind: "categories" | "tags";
  legend: string;
  hint: string;
  newLabel: string;
  selected: string[];
  onChange: (ids: string[]) => void;
  max: number;
  error?: string | undefined;
}) {
  const [rows, setRows] = useState<TaxonomyRow[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void adminRequest<{ items: TaxonomyRow[] }>("GET", `/taxonomy/${kind}`).then((r) => {
      if (live) setRows(r.ok ? r.data.items : []);
    });
    return () => {
      live = false;
    };
  }, [kind]);

  const create = async () => {
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    setProblem(null);
    const result = await adminRequest<TaxonomyRow>("POST", `/taxonomy/${kind}`, { name: clean });
    setBusy(false);
    if (!result.ok)
      return setProblem(
        result.code === "name_taken"
          ? messages.content.taxonomy.taken
          : messages.content.taxonomy.errName,
      );
    setRows((current) =>
      [...(current ?? []), result.data].sort((a, b) => a.name.localeCompare(b.name)),
    );
    onChange([...selected, result.data.id]);
    setName("");
  };

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{legend}</legend>
      <p className="tp-muted">{hint}</p>
      {rows === null ? <p className="tp-muted">{m.loading}</p> : null}
      {rows && rows.length === 0 ? <p className="tp-muted">{p.noneYet}</p> : null}
      {rows?.map((row) => {
        const on = selected.includes(row.id);
        return (
          <label key={row.id} className="check" style={{ minHeight: 44, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={on}
              disabled={!on && selected.length >= max}
              onChange={() =>
                onChange(on ? selected.filter((id) => id !== row.id) : [...selected, row.id])
              }
            />
            <span>{row.name}</span>
          </label>
        );
      })}
      {error ? <p className="field__error">{error}</p> : null}
      <div className="tp-media-row">
        <TextField
          label={newLabel}
          value={name}
          maxLength={60}
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void create();
            }
          }}
          error={problem ?? undefined}
          autoComplete="off"
        />
        <button
          type="button"
          className="tp-btn tp-btn--secondary"
          disabled={busy || !name.trim()}
          onClick={() => void create()}
        >
          {p.addAndChoose}
          <span className="tp-visually-hidden"> {legend}</span>
        </button>
      </div>
    </fieldset>
  );
}

/** The cover picture and where the subject is, so a card's crop keeps it in view (FR-PRM-05). */
function CoverField({
  value,
  onChange,
  error,
}: {
  value: Cover | null | undefined;
  onChange: (cover: Cover | null) => void;
  error?: string | undefined;
}) {
  const [item, setItem] = useState<MediaItem | null>(null);
  const [open, setOpen] = useState(false);
  const id = value?.mediaId ?? null;
  useEffect(() => {
    let live = true;
    if (!id) {
      setItem(null);
      return;
    }
    void adminRequest<{ item: MediaItem }>("GET", `/media/${id}`).then((r) => {
      if (live && r.ok) setItem(r.data.item);
    });
    return () => {
      live = false;
    };
  }, [id]);
  const pct = (n: number) => Math.round(n * 100);

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{p.cover}</legend>
      <p className="tp-muted">{p.coverHint}</p>
      {value ? (
        <div className="tp-stack">
          <div className="tp-cover-preview" aria-label={p.focalPreview} role="group">
            {item ? (
              // eslint-disable-next-line @next/next/no-img-element -- files come from the storage provider
              <img
                src={item.url}
                alt=""
                style={{ objectPosition: `${pct(value.focalX)}% ${pct(value.focalY)}%` }}
              />
            ) : (
              <span className="tp-muted">{m.loading}</span>
            )}
          </div>
          <h3 className="tp-subtitle">{p.focalHeading}</h3>
          <p className="tp-muted">{p.focalLead}</p>
          <div className="field">
            <label className="field__label" htmlFor="focal-x">
              {p.focalX}
            </label>
            <input
              id="focal-x"
              type="range"
              min={0}
              max={100}
              value={pct(value.focalX)}
              onChange={(e) => onChange({ ...value, focalX: Number(e.target.value) / 100 })}
              aria-valuetext={`${pct(value.focalX)}%`}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="focal-y">
              {p.focalY}
            </label>
            <input
              id="focal-y"
              type="range"
              min={0}
              max={100}
              value={pct(value.focalY)}
              onChange={(e) => onChange({ ...value, focalY: Number(e.target.value) / 100 })}
              aria-valuetext={`${pct(value.focalY)}%`}
            />
          </div>
        </div>
      ) : null}
      {error ? <p className="field__error">{error}</p> : null}
      <div className="tp-media-row">
        <button
          type="button"
          className="tp-btn tp-btn--secondary tp-btn--small"
          onClick={() => setOpen(true)}
        >
          {value ? p.coverChange : p.coverChoose}
        </button>
        {value ? (
          <button
            type="button"
            className="tp-btn tp-btn--secondary tp-btn--small"
            onClick={() => onChange(null)}
          >
            {p.coverRemove}
          </button>
        ) : null}
      </div>
      {open ? (
        <MediaPicker
          onClose={() => setOpen(false)}
          onPick={(picked) => {
            setOpen(false);
            onChange({
              mediaId: picked.id,
              focalX: value?.focalX ?? 0.5,
              focalY: value?.focalY ?? 0.5,
            });
          }}
        />
      ) : null}
    </fieldset>
  );
}

// FR-PRJ-*, FR-PRM-*: the fields of a project. Limits are the SRS's; the API checks them again.
export function ProjectFields({ content, onChange, errors }: FieldsProps) {
  const set = (patch: Record<string, unknown>) => onChange({ ...content, ...patch });
  const doc = (key: string) => content[key] as RichDoc | undefined;
  const gallery = (content["gallery"] as Shot[] | undefined) ?? [];
  const links = (content["externalLinks"] as Link[] | undefined) ?? [];
  const video = String(content["videoUrl"] ?? "");
  const permitted = content["clientPermission"] === true;

  return (
    <div className="tp-stack">
      <TextField
        label={p.summary}
        hint={p.summaryHint}
        value={String(content["summary"] ?? "")}
        maxLength={210}
        onChange={(e) => set({ summary: e.target.value })}
        error={problemText(errors["content.summary"])}
        autoComplete="off"
      />
      <TaxonomyChoice
        kind="categories"
        legend={p.categories}
        hint={p.categoriesHint}
        newLabel={p.newCategory}
        max={10}
        selected={(content["categoryIds"] as string[] | undefined) ?? []}
        onChange={(ids) => set({ categoryIds: ids })}
        error={problemText(errors["content.categoryIds"])}
      />
      <TaxonomyChoice
        kind="tags"
        legend={p.tags}
        hint={p.tagsHint}
        newLabel={p.newTag}
        max={15}
        selected={(content["tagIds"] as string[] | undefined) ?? []}
        onChange={(ids) => set({ tagIds: ids })}
        error={problemText(errors["content.tagIds"])}
      />
      <p>
        <Link href="/admin/taxonomy" className="tp-textbtn">
          {p.manage}
        </Link>
      </p>

      <TextField
        label={p.role}
        value={String(content["role"] ?? "")}
        maxLength={210}
        onChange={(e) => set({ role: e.target.value })}
        error={problemText(errors["content.role"])}
        autoComplete="off"
      />
      <TextField
        label={p.period}
        hint={p.periodHint}
        value={String(content["period"] ?? "")}
        maxLength={110}
        onChange={(e) => set({ period: e.target.value })}
        autoComplete="off"
      />

      <p className="tp-muted">{p.partsHint}</p>
      <RichTextEditor
        label={p.challenge}
        value={doc("challenge")}
        onChange={(d) => set({ challenge: d })}
      />
      <RichTextEditor
        label={p.approach}
        value={doc("approach")}
        onChange={(d) => set({ approach: d })}
      />
      <RichTextEditor
        label={p.outcome}
        value={doc("outcome")}
        onChange={(d) => set({ outcome: d })}
      />

      <CoverField
        value={content["cover"] as Cover | null | undefined}
        onChange={(cover) => set({ cover })}
        error={problemText(errors["content.cover"])}
      />

      <RepeatingList<Shot>
        legend={`${p.gallery} (${gallery.length}/20)`}
        itemLabel={p.galleryItem}
        items={gallery}
        onChange={(next) => set({ gallery: next })}
        blank={() => ({ mediaId: "", caption: "" })}
        max={20}
        render={(item, update, i) => (
          <>
            <MediaField
              label={`${p.galleryPicture} ${i + 1}`}
              hint={p.coverHint}
              value={item.mediaId || null}
              onChange={(id) => update({ ...item, mediaId: id ?? "" })}
            />
            <TextField
              label={`${p.galleryCaption} ${i + 1}`}
              value={item.caption ?? ""}
              maxLength={210}
              onChange={(e) => update({ ...item, caption: e.target.value })}
              autoComplete="off"
            />
          </>
        )}
      />
      <p className="tp-muted">{p.galleryHint}</p>

      <TextField
        label={p.video}
        hint={p.videoHint}
        value={video}
        onChange={(e) => set({ videoUrl: e.target.value })}
        error={!httpsOnly(video) ? p.errUrl : problemText(errors["content.videoUrl"])}
        autoComplete="off"
      />

      <fieldset className="tp-fieldset">
        <legend className="field__label">{p.clientHeading}</legend>
        <p className="tp-muted">{p.clientLead}</p>
        <TextField
          label={p.clientName}
          value={String(content["clientName"] ?? "")}
          maxLength={110}
          onChange={(e) => set({ clientName: e.target.value })}
          autoComplete="off"
        />
        <CheckboxField
          label={p.clientPermission}
          checked={permitted}
          onChange={(e) => set({ clientPermission: e.target.checked })}
        />
      </fieldset>

      <RepeatingList<Link>
        legend={p.links}
        itemLabel={p.linkItem}
        items={links}
        onChange={(next) => set({ externalLinks: next })}
        blank={() => ({ label: "", url: "" })}
        max={10}
        render={(item, update, i) => (
          <>
            <TextField
              label={`${p.linkLabel} ${i + 1}`}
              value={item.label}
              maxLength={70}
              onChange={(e) => update({ ...item, label: e.target.value })}
              autoComplete="off"
            />
            <TextField
              label={`${p.linkUrl} ${i + 1}`}
              value={item.url}
              onChange={(e) => update({ ...item, url: e.target.value })}
              error={!httpsOnly(item.url) ? p.errUrl : undefined}
              autoComplete="off"
            />
          </>
        )}
      />

      <CheckboxField
        label={p.featured}
        hint={p.featuredHint}
        checked={content["featured"] === true}
        onChange={(e) => set({ featured: e.target.checked })}
      />
      <RelatedPicker
        legend={p.relatedServices}
        type="SERVICE"
        max={12}
        selected={(content["relatedServiceIds"] as string[] | undefined) ?? []}
        onChange={(ids) => set({ relatedServiceIds: ids })}
        error={problemText(errors["content.relatedServiceIds"])}
      />
    </div>
  );
}
