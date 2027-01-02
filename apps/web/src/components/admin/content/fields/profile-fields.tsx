"use client";

import { SKILL_LEVELS, type RichDoc } from "@app/shared";
import { useState } from "react";
import { messages } from "../../../../lib/i18n/messages";
import { CheckboxField } from "../../../forms/checkbox-field";
import { SelectField } from "../../../forms/select-field";
import { TextField } from "../../../forms/text-field";
import { MediaField } from "../../media/media-field";
import type { FieldsProps } from "../content-editor";
import { problemText } from "../problem-text";
import { RichTextEditor } from "../rich-text-editor";

const m = messages.content;
const p = m.profile;
const httpsOnly = (v: string) => v.trim() === "" || /^https:\/\/\S+$/.test(v.trim());

/** A year typed digit by digit: the text is kept here, and the number is passed up once it is four digits. */
function YearField({
  value,
  onChange,
  error,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
  error?: string | undefined;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const bad = text !== "" && !/^\d{4}$/.test(text);
  return (
    <TextField
      label={p.year}
      inputMode="numeric"
      value={text}
      maxLength={4}
      onChange={(e) => {
        const v = e.target.value.trim();
        setText(v);
        if (v === "") onChange(null);
        else if (/^\d{4}$/.test(v)) onChange(Number(v));
      }}
      error={bad ? p.errYear : error}
      autoComplete="off"
    />
  );
}

// FR-ABT-*, FR-PFM-01, 02: one profile entry. Which fields show depends on its kind, which is set
// when the entry is created and does not change. Nothing here writes the Owner's words for them.
export function ProfileFields({ content, onChange, errors }: FieldsProps) {
  const set = (patch: Record<string, unknown>) => onChange({ ...content, ...patch });
  const err = (key: string) => problemText(errors[`content.${key}`]);
  const str = (key: string) => String(content[key] ?? "");
  const kind = content["kind"];

  if (kind === "ABOUT") {
    const portrait = content["portrait"] as { mediaId: string } | null | undefined;
    return (
      <div className="tp-stack">
        <TextField
          label={p.tagline}
          hint={p.taglineHint}
          value={str("tagline")}
          maxLength={120}
          onChange={(e) => set({ tagline: e.target.value })}
          error={err("tagline")}
          autoComplete="off"
        />
        <RichTextEditor
          label={p.biography}
          value={content["biography"] as RichDoc | undefined}
          onChange={(doc) => set({ biography: doc })}
          error={err("biography")}
        />
        <MediaField
          label={p.portrait}
          hint={p.portraitHint}
          value={portrait?.mediaId ?? null}
          onChange={(id) => set({ portrait: id ? { mediaId: id } : null })}
          error={err("portrait")}
        />
      </div>
    );
  }

  if (kind === "SKILL") {
    return (
      <div className="tp-stack">
        <TextField
          label={p.category}
          hint={p.categoryHint}
          value={str("category")}
          maxLength={50}
          onChange={(e) => set({ category: e.target.value })}
          error={err("category")}
          autoComplete="off"
        />
        <SelectField
          label={p.level}
          value={str("level")}
          onChange={(e) => set({ level: e.target.value === "" ? null : e.target.value })}
          options={[
            { value: "", label: p.levelNone },
            ...SKILL_LEVELS.map((level) => ({ value: level, label: p.levels[level]! })),
          ]}
        />
        <p className="field__hint">{p.levelHint}</p>
      </div>
    );
  }

  if (kind === "EXPERIENCE") {
    const current = content["current"] === true;
    return (
      <div className="tp-stack">
        <TextField
          label={p.organisation}
          value={str("organisation")}
          maxLength={150}
          onChange={(e) => set({ organisation: e.target.value })}
          error={err("organisation")}
          autoComplete="off"
        />
        <div className="tp-filters">
          <TextField
            label={p.start}
            type="month"
            value={str("start")}
            onChange={(e) => set({ start: e.target.value })}
            error={err("start")}
          />
          <TextField
            label={p.end}
            type="month"
            value={current ? "" : str("end")}
            disabled={current}
            onChange={(e) => set({ end: e.target.value })}
            error={err("end")}
          />
        </div>
        <CheckboxField
          label={p.current}
          checked={current}
          onChange={(e) => set({ current: e.target.checked, end: e.target.checked ? null : "" })}
        />
        <TextField
          label={p.summary}
          hint={p.summaryHint}
          value={str("summary")}
          maxLength={1000}
          onChange={(e) => set({ summary: e.target.value })}
          error={err("summary")}
          autoComplete="off"
        />
      </div>
    );
  }

  if (kind === "EDUCATION" || kind === "CERTIFICATION") {
    const who = kind === "EDUCATION" ? "institution" : "issuer";
    const year = content["year"];
    const link = str("link");
    return (
      <div className="tp-stack">
        <TextField
          label={kind === "EDUCATION" ? p.institution : p.issuer}
          value={str(who)}
          maxLength={150}
          onChange={(e) => set({ [who]: e.target.value })}
          error={err(who)}
          autoComplete="off"
        />
        <YearField
          value={typeof year === "number" ? year : null}
          onChange={(next) => set({ year: next })}
          error={err("year")}
        />
        <TextField
          label={p.link}
          hint={p.linkHint}
          value={link}
          maxLength={500}
          onChange={(e) => set({ link: e.target.value })}
          error={httpsOnly(link) ? err("link") : p.errLink}
          autoComplete="off"
        />
      </div>
    );
  }

  return null;
}
