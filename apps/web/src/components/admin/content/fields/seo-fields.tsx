"use client";

import { publicPath, SEO_LIMITS } from "@app/shared";
import { format, messages } from "../../../../lib/i18n/messages";
import { CheckboxField } from "../../../forms/checkbox-field";
import { TextField } from "../../../forms/text-field";
import { MediaField } from "../../media/media-field";
import type { FieldsProps } from "../content-editor";

const s = messages.content.seo;
type Seo = {
  title?: string | null;
  description?: string | null;
  image?: { mediaId: string } | null;
  noindex?: boolean;
};

export type SeoWarning =
  "description_missing" | "title_long" | "description_long" | "image_missing" | "noindex";

/**
 * FR-SEO-02: what is missing or too long in how a page appears. These are advice, never a block.
 * A typed value cannot exceed its limit (the fields stop at it), so a "too long" warning can only
 * come from a default, such as a long title or summary.
 */
export function seoWarnings(
  seo: Seo | undefined,
  defaults: { title: string; description: string },
): SeoWarning[] {
  const out: SeoWarning[] = [];
  const title = (seo?.title ?? "").trim() || defaults.title.trim();
  const description = (seo?.description ?? "").trim() || defaults.description.trim();
  if (!description) out.push("description_missing");
  if ([...title].length > SEO_LIMITS.title) out.push("title_long");
  if ([...description].length > SEO_LIMITS.description) out.push("description_long");
  if (!seo?.image?.mediaId) out.push("image_missing");
  if (seo?.noindex) out.push("noindex");
  return out;
}

// FR-SEO-01..03: title, description and sharing picture with defaults, a preview of both
// appearances, and the option to leave a page out of search results.
export function SeoFields({
  content,
  onChange,
  item,
  defaultDescription,
}: FieldsProps & { defaultDescription: string }) {
  const seo = (content["seo"] ?? {}) as Seo;
  const set = (patch: Partial<Seo>) => onChange({ ...content, seo: { ...seo, ...patch } });
  const defaults = { title: item.title, description: defaultDescription };
  const title = (seo.title ?? "").trim() || defaults.title;
  const description = (seo.description ?? "").trim() || defaults.description;
  const warnings = seoWarnings(seo, defaults);
  const path = publicPath(item.type, item.slug);
  const counter = (value: string, max: number) =>
    format(s.counter, { n: String([...value].length), max: String(max) });

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{s.heading}</legend>
      <p className="field__hint">{s.lead}</p>
      <TextField
        label={s.title}
        hint={`${format(s.titleHint, { max: String(SEO_LIMITS.title) })} ${counter(seo.title ?? "", SEO_LIMITS.title)}`}
        value={seo.title ?? ""}
        maxLength={SEO_LIMITS.title}
        onChange={(e) => set({ title: e.target.value })}
        autoComplete="off"
      />
      <TextField
        label={s.description}
        hint={`${format(s.descriptionHint, {
          max: String(SEO_LIMITS.description),
          default: defaultDescription.trim()
            ? `“${defaultDescription.trim()}”`
            : s.descriptionNoDefault,
        })} ${counter(seo.description ?? "", SEO_LIMITS.description)}`}
        value={seo.description ?? ""}
        maxLength={SEO_LIMITS.description}
        onChange={(e) => set({ description: e.target.value })}
        autoComplete="off"
      />
      <MediaField
        label={s.image}
        hint={s.imageHint}
        value={seo.image?.mediaId ?? null}
        onChange={(id) => set({ image: id ? { mediaId: id } : null })}
      />
      <CheckboxField
        label={s.noindex}
        hint={s.noindexHint}
        checked={seo.noindex === true}
        onChange={(e) => set({ noindex: e.target.checked })}
      />

      <div className="tp-stack" data-testid="seo-preview">
        <h3 className="tp-subtitle">{s.previewSearch}</h3>
        <div className="tp-seo-card">
          <p className="tp-seo-card__title">{title}</p>
          <p className="tp-muted">{path ?? ""}</p>
          <p>{description}</p>
        </div>
        <h3 className="tp-subtitle">{s.previewShare}</h3>
        <div className="tp-seo-card">
          <p className="tp-muted">{seo.image?.mediaId ? s.previewImage : s.previewNoImage}</p>
          <p className="tp-seo-card__title">{title}</p>
          <p>{description}</p>
        </div>
      </div>

      <div aria-live="polite" data-testid="seo-warnings">
        <h3 className="tp-subtitle">{s.warningsHeading}</h3>
        {warnings.length === 0 ? (
          <p className="tp-muted">{s.noWarnings}</p>
        ) : (
          <ul>
            {warnings.map((w) => (
              <li key={w}>
                {format(s.warnings[w]!, {
                  max: String(w === "title_long" ? SEO_LIMITS.title : SEO_LIMITS.description),
                })}
              </li>
            ))}
          </ul>
        )}
      </div>
    </fieldset>
  );
}
