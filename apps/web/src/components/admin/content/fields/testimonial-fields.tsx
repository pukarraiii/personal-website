"use client";

import { TESTIMONIAL_QUOTE_MAX } from "@app/shared";
import { useEffect, useState } from "react";
import { adminRequest } from "../../../../lib/api/admin-client";
import { isoToNepalLocal, type ContentItem } from "../../../../lib/content";
import { format, messages } from "../../../../lib/i18n/messages";
import { CheckboxField } from "../../../forms/checkbox-field";
import { SelectField } from "../../../forms/select-field";
import { TextField } from "../../../forms/text-field";
import { MediaField } from "../../media/media-field";
import { Modal } from "../../modal";
import type { FieldsProps } from "../content-editor";
import { problemText } from "../problem-text";

const m = messages.content;
const t = m.testimonial;

/** The site day today, as YYYY-MM-DD in Nepal time. */
const today = () => isoToNepalLocal(new Date().toISOString()).slice(0, 10);

function OneOf({
  label,
  type,
  value,
  onChange,
  error,
}: {
  label: string;
  type: "SERVICE" | "PROJECT";
  value: string;
  onChange: (id: string | null) => void;
  error?: string | undefined;
}) {
  const [items, setItems] = useState<ContentItem[]>([]);
  useEffect(() => {
    let live = true;
    void adminRequest<{ items: ContentItem[] }>(
      "GET",
      `/content?type=${type}&sort=title&limit=100`,
    ).then((r) => {
      if (live && r.ok) setItems(r.data.items.filter((i) => i.state !== "TRASH"));
    });
    return () => {
      live = false;
    };
  }, [type]);
  return (
    <SelectField
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value || null)}
      error={error}
      options={[
        { value: "", label: t.relatedNone },
        ...items.map((i) => ({ value: i.id, label: i.title })),
      ]}
    />
  );
}

// FR-TST-*, FR-TSM-*: a testimonial and the evidence of permission. Nothing here writes or suggests
// testimonial text (FR-TSM-05); the Owner types what the person said.
export function TestimonialFields({ content, onChange, errors, saveNow }: FieldsProps) {
  const set = (patch: Record<string, unknown>) => onChange({ ...content, ...patch });
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const quote = String(content["quotation"] ?? "");
  const photo = content["photo"] as { mediaId: string } | null | undefined;
  const permission = content["permission"] === true;
  const withdrawnOn = content["permissionWithdrawnOn"] as string | null | undefined;

  return (
    <div className="tp-stack">
      <div className="field">
        <label className="field__label" htmlFor="quotation">
          {t.quotation}
        </label>
        <textarea
          id="quotation"
          className="tp-input tp-textarea"
          rows={5}
          value={quote}
          onChange={(e) => set({ quotation: e.target.value })}
          aria-describedby="quotation-count"
          aria-invalid={errors["content.quotation"] ? true : undefined}
        />
        <p
          id="quotation-count"
          className={[...quote].length > TESTIMONIAL_QUOTE_MAX ? "field__error" : "tp-muted"}
          aria-live="polite"
        >
          {format(m.richText.characters, {
            n: String([...quote].length),
            max: String(TESTIMONIAL_QUOTE_MAX),
          })}
        </p>
        {errors["content.quotation"] ? (
          <p className="field__error">{problemText(errors["content.quotation"])}</p>
        ) : null}
      </div>
      <TextField
        label={t.attribution}
        hint={t.attributionHint}
        value={String(content["attribution"] ?? "")}
        maxLength={110}
        onChange={(e) => set({ attribution: e.target.value })}
        error={problemText(errors["content.attribution"])}
        autoComplete="off"
      />
      <TextField
        label={t.roleOrganisation}
        hint={t.roleHint}
        value={String(content["roleOrganisation"] ?? "")}
        maxLength={160}
        onChange={(e) => set({ roleOrganisation: e.target.value })}
        autoComplete="off"
      />

      <MediaField
        label={t.photo}
        hint={t.photoHint}
        value={photo?.mediaId ?? null}
        error={problemText(errors["content.photo"])}
        onChange={(id) => set({ photo: id ? { mediaId: id } : null })}
      />
      <CheckboxField
        label={t.photoPermitted}
        checked={content["photoPermitted"] === true}
        onChange={(e) => set({ photoPermitted: e.target.checked })}
      />

      <fieldset className="tp-fieldset">
        <legend className="field__label">{t.permissionHeading}</legend>
        <p className="tp-muted">{t.permissionLead}</p>
        {withdrawnOn && !permission ? (
          <p className="tp-muted">{format(t.withdrawn, { date: withdrawnOn })}</p>
        ) : null}
        <CheckboxField
          label={t.permission}
          checked={permission}
          onChange={(e) =>
            set({
              permission: e.target.checked,
              ...(e.target.checked ? { permissionWithdrawnOn: null } : {}),
            })
          }
        />
        {errors["content.permission"] ? (
          <p className="field__error">{problemText(errors["content.permission"])}</p>
        ) : null}
        <div className="field">
          <label className="field__label" htmlFor="permission-date">
            {t.permissionDate}
          </label>
          <input
            id="permission-date"
            type="date"
            className="tp-select"
            value={String(content["permissionDate"] ?? "")}
            max={today()}
            onChange={(e) => set({ permissionDate: e.target.value || null })}
            aria-invalid={errors["content.permissionDate"] ? true : undefined}
          />
          {errors["content.permissionDate"] ? (
            <p className="field__error">{problemText(errors["content.permissionDate"])}</p>
          ) : null}
        </div>
        <TextField
          label={t.permissionNote}
          hint={t.permissionNoteHint}
          value={String(content["permissionNote"] ?? "")}
          maxLength={510}
          onChange={(e) => set({ permissionNote: e.target.value })}
          autoComplete="off"
        />
        {permission ? (
          <div>
            <button
              type="button"
              className="tp-btn tp-btn--warning"
              onClick={() => setConfirming(true)}
            >
              {t.withdraw}
            </button>
          </div>
        ) : null}
      </fieldset>

      <OneOf
        label={t.relatedService}
        type="SERVICE"
        value={String(content["relatedServiceId"] ?? "")}
        onChange={(id) => set({ relatedServiceId: id })}
        error={problemText(errors["content.relatedServiceId"])}
      />
      <OneOf
        label={t.relatedProject}
        type="PROJECT"
        value={String(content["relatedProjectId"] ?? "")}
        onChange={(id) => set({ relatedProjectId: id })}
        error={problemText(errors["content.relatedProjectId"])}
      />
      <CheckboxField
        label={t.featured}
        checked={content["featured"] === true}
        onChange={(e) => set({ featured: e.target.checked })}
      />

      {confirming ? (
        <Modal titleId="withdraw-title" onEscape={() => setConfirming(false)}>
          <div>
            <h2 id="withdraw-title" className="tp-subtitle">
              {t.withdrawTitle}
            </h2>
            <p className="tp-muted" style={{ marginTop: 8 }}>
              {t.withdrawDetail}
            </p>
          </div>
          <div className="tp-actions">
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              data-autofocus
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              {m.cancel}
            </button>
            <button
              type="button"
              className="tp-btn tp-btn--warning"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={async () => {
                setPending(true);
                await saveNow({ ...content, permission: false, permissionWithdrawnOn: today() });
                setPending(false);
                setConfirming(false);
              }}
            >
              {pending ? t.withdrawing : t.withdrawConfirm}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
