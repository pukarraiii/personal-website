"use client";

import { HOME_FEATURED_LIMITS, HOME_SECTIONS, type HomeSection } from "@app/shared";
import { messages } from "../../../../lib/i18n/messages";
import { CheckboxField } from "../../../forms/checkbox-field";
import { Notice } from "../../../forms/notice";
import { TextField } from "../../../forms/text-field";
import { MediaField } from "../../media/media-field";
import type { FieldsProps } from "../content-editor";
import { problemText } from "../problem-text";
import { FeaturedPicker, useItems } from "./featured-picker";
import { RepeatingList } from "./repeating-list";

const h = messages.content.home;

type Cta = { label: string; target: string };
type SectionRow = { section: HomeSection; visible: boolean };
type Highlight = { label: string; value: string };
type Step = { title: string; detail?: string | null };
type Logo = {
  name: string;
  image: { mediaId: string };
  permission: boolean;
  permissionDate?: string | null;
};

const okTarget = (v: string) =>
  v.trim() === "" ||
  (v.startsWith("/") && !v.startsWith("//") && !/\s|\\/.test(v)) ||
  /^https:\/\/\S+$/.test(v);

/** The stored order, with any section the Owner has not placed yet added at the end, shown. */
export function effectiveSections(stored: unknown): SectionRow[] {
  const list = Array.isArray(stored) ? (stored as SectionRow[]) : [];
  const seen = new Set(list.map((s) => s.section));
  return [
    ...list,
    ...HOME_SECTIONS.filter((s) => !seen.has(s)).map((section) => ({ section, visible: true })),
  ];
}

/**
 * FR-PGM-02, FR-HOM-07: which chosen sections will not appear, and why. A section appears only when
 * it is shown and has published content. `published` holds the ids of live items by type.
 */
export function sectionsNotAppearing(
  content: Record<string, unknown>,
  published: { services: Set<string>; projects: Set<string>; testimonials: Set<string> } | null,
): { section: HomeSection; why: "hidden" | "empty" }[] {
  const arr = (key: string) => (Array.isArray(content[key]) ? (content[key] as unknown[]) : []);
  const ids = (key: string) => arr(key) as string[];
  const closing = content["closing"] as { headline?: string | null; cta?: Cta | null } | undefined;
  const has: Record<HomeSection, boolean | null> = {
    HIGHLIGHTS: arr("highlights").length > 0,
    SERVICES: published ? ids("featuredServiceIds").some((i) => published.services.has(i)) : null,
    PROJECTS: published ? ids("featuredProjectIds").some((i) => published.projects.has(i)) : null,
    TESTIMONIALS: published
      ? ids("featuredTestimonialIds").some((i) => published.testimonials.has(i))
      : null,
    LOGOS: (arr("logos") as Logo[]).some((l) => l.permission === true),
    PROCESS: arr("processSteps").length > 0,
    CLOSING: Boolean(closing?.headline?.trim() || closing?.cta),
  };
  const out: { section: HomeSection; why: "hidden" | "empty" }[] = [];
  for (const row of effectiveSections(content["sections"])) {
    if (!row.visible) out.push({ section: row.section, why: "hidden" });
    else if (has[row.section] === false) out.push({ section: row.section, why: "empty" });
  }
  return out;
}

function CtaField({
  legend,
  value,
  onChange,
  error,
}: {
  legend: string;
  value: Cta | null | undefined;
  onChange: (next: Cta | null) => void;
  error?: string | undefined;
}) {
  const label = value?.label ?? "";
  const target = value?.target ?? "";
  const push = (l: string, t: string) =>
    onChange(l === "" && t === "" ? null : { label: l, target: t });
  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{legend}</legend>
      <TextField
        label={`${legend}: ${h.buttonLabel}`}
        value={label}
        maxLength={30}
        onChange={(e) => push(e.target.value, target)}
        error={error}
        autoComplete="off"
      />
      <TextField
        label={`${legend}: ${h.buttonTarget}`}
        hint={h.buttonHint}
        value={target}
        maxLength={500}
        onChange={(e) => push(label, e.target.value)}
        error={okTarget(target) ? undefined : h.errTarget}
        autoComplete="off"
      />
    </fieldset>
  );
}

// FR-HOM-*, FR-PGM-01..04: the Home page. Every figure and logo is the Owner's own; nothing here
// generates or estimates content (FR-HOM-08, BR-02).
export function HomeFields({ content, onChange, errors }: FieldsProps) {
  const set = (patch: Record<string, unknown>) => onChange({ ...content, ...patch });
  const hero = (content["hero"] ?? {}) as Record<string, unknown>;
  const setHero = (patch: Record<string, unknown>) => set({ hero: { ...hero, ...patch } });
  const closing = (content["closing"] ?? {}) as { headline?: string | null; cta?: Cta | null };
  const sections = effectiveSections(content["sections"]);
  const services = useItems("SERVICE");
  const projects = useItems("PROJECT");
  const testimonials = useItems("TESTIMONIAL");
  const livePublished = (list: { id: string; state: string }[] | null) =>
    new Set((list ?? []).filter((i) => i.state === "PUBLISHED").map((i) => i.id));
  const loaded = services.items && projects.items && testimonials.items;
  const notAppearing = sectionsNotAppearing(
    content,
    loaded
      ? {
          services: livePublished(services.items),
          projects: livePublished(projects.items),
          testimonials: livePublished(testimonials.items),
        }
      : null,
  );
  const ids = (key: string) => (Array.isArray(content[key]) ? (content[key] as string[]) : []);
  const moveSection = (index: number, delta: -1 | 1) => {
    const next = [...sections];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    set({ sections: next });
  };
  const hi = (content["highlights"] ?? []) as Highlight[];
  const steps = (content["processSteps"] ?? []) as Step[];
  const logos = (content["logos"] ?? []) as Logo[];
  const heroImage = hero["image"] as { mediaId: string } | null | undefined;

  return (
    <div className="tp-stack">
      <Notice tone="info" title={h.locked} />

      <h2 className="tp-subtitle">{h.heroHeading}</h2>
      <p className="tp-muted">{h.heroLead}</p>
      <TextField
        label={h.headline}
        value={String(hero["headline"] ?? "")}
        maxLength={80}
        onChange={(e) => setHero({ headline: e.target.value })}
        error={problemText(errors["content.hero.headline"])}
        autoComplete="off"
      />
      <TextField
        label={h.statement}
        value={String(hero["statement"] ?? "")}
        maxLength={220}
        onChange={(e) => setHero({ statement: e.target.value })}
        error={problemText(errors["content.hero.statement"])}
        autoComplete="off"
      />
      <MediaField
        label={h.image}
        hint={messages.content.project.coverHint}
        value={heroImage?.mediaId ?? null}
        onChange={(id) => setHero({ image: id ? { mediaId: id } : null })}
        error={problemText(errors["content.hero.image"])}
      />
      <CtaField
        legend={h.primary}
        value={hero["primary"] as Cta | null | undefined}
        onChange={(cta) => setHero({ primary: cta })}
        error={problemText(errors["content.hero.primary"])}
      />
      <CtaField
        legend={h.secondary}
        value={hero["secondary"] as Cta | null | undefined}
        onChange={(cta) => setHero({ secondary: cta })}
      />

      <h2 className="tp-subtitle">{h.sectionsHeading}</h2>
      <p className="tp-muted">{h.sectionsLead}</p>
      <ol className="tp-repeat">
        {sections.map((row, index) => (
          <li key={row.section} className="tp-repeat__item">
            <div className="tp-stack">
              <CheckboxField
                label={`${h.show}: ${h.sections[row.section]}`}
                checked={row.visible}
                onChange={(e) =>
                  set({
                    sections: sections.map((s) =>
                      s.section === row.section ? { ...s, visible: e.target.checked } : s,
                    ),
                  })
                }
              />
              <div className="tp-media-row">
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--small"
                  disabled={index === 0}
                  onClick={() => moveSection(index, -1)}
                >
                  {h.moveUp}
                  <span className="tp-visually-hidden"> {h.sections[row.section]}</span>
                </button>
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--small"
                  disabled={index === sections.length - 1}
                  onClick={() => moveSection(index, 1)}
                >
                  {h.moveDown}
                  <span className="tp-visually-hidden"> {h.sections[row.section]}</span>
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div aria-live="polite" data-testid="not-appearing">
        {loaded ? (
          notAppearing.length === 0 ? (
            <p className="tp-muted">{h.allAppear}</p>
          ) : (
            <div className="tp-stack">
              <h3 className="tp-subtitle">{h.willNotAppear}</h3>
              <ul>
                {notAppearing.map((n) => (
                  <li key={n.section}>
                    {h.sections[n.section]}: {h.why[n.why]}
                  </li>
                ))}
              </ul>
            </div>
          )
        ) : null}
      </div>

      <FeaturedPicker
        legend={h.featuredServices}
        type="SERVICE"
        selected={ids("featuredServiceIds")}
        onChange={(next) => set({ featuredServiceIds: next })}
        max={HOME_FEATURED_LIMITS.services}
      />
      <FeaturedPicker
        legend={h.featuredProjects}
        type="PROJECT"
        selected={ids("featuredProjectIds")}
        onChange={(next) => set({ featuredProjectIds: next })}
        max={HOME_FEATURED_LIMITS.projects}
      />
      <FeaturedPicker
        legend={h.featuredTestimonials}
        type="TESTIMONIAL"
        selected={ids("featuredTestimonialIds")}
        onChange={(next) => set({ featuredTestimonialIds: next })}
        max={HOME_FEATURED_LIMITS.testimonials}
      />

      <RepeatingList<Highlight>
        legend={h.highlights}
        itemLabel={h.highlightItem}
        items={hi}
        max={8}
        blank={() => ({ label: "", value: "" })}
        onChange={(next) => set({ highlights: next })}
        render={(item, update, i) => (
          <>
            {i === 0 ? <p className="field__hint">{h.highlightsHint}</p> : null}
            <TextField
              label={`${h.highlightLabel} ${i + 1}`}
              value={item.label}
              maxLength={60}
              onChange={(e) => update({ ...item, label: e.target.value })}
              autoComplete="off"
            />
            <TextField
              label={`${h.highlightValue} ${i + 1}`}
              value={item.value}
              maxLength={30}
              onChange={(e) => update({ ...item, value: e.target.value })}
              autoComplete="off"
            />
          </>
        )}
      />

      <RepeatingList<Step>
        legend={h.process}
        itemLabel={h.processItem}
        items={steps}
        max={8}
        blank={() => ({ title: "", detail: "" })}
        onChange={(next) => set({ processSteps: next })}
        render={(item, update, i) => (
          <>
            <TextField
              label={`${h.processTitle} ${i + 1}`}
              value={item.title}
              maxLength={80}
              onChange={(e) => update({ ...item, title: e.target.value })}
              autoComplete="off"
            />
            <TextField
              label={`${h.processDetail} ${i + 1}`}
              value={item.detail ?? ""}
              maxLength={300}
              onChange={(e) => update({ ...item, detail: e.target.value })}
              autoComplete="off"
            />
          </>
        )}
      />

      <RepeatingList<Logo>
        legend={h.logos}
        itemLabel={h.logoItem}
        items={logos}
        max={24}
        blank={() => ({
          name: "",
          image: { mediaId: "" },
          permission: false,
          permissionDate: null,
        })}
        onChange={(next) => set({ logos: next })}
        render={(item, update, i) => (
          <>
            {i === 0 ? <p className="field__hint">{h.logosHint}</p> : null}
            <TextField
              label={`${h.logoName} ${i + 1}`}
              value={item.name}
              maxLength={100}
              onChange={(e) => update({ ...item, name: e.target.value })}
              autoComplete="off"
            />
            <MediaField
              label={`${h.logoImage} ${i + 1}`}
              hint={messages.content.project.coverHint}
              value={item.image.mediaId || null}
              onChange={(id) => update({ ...item, image: { mediaId: id ?? "" } })}
            />
            <CheckboxField
              label={`${h.logoPermission} (${i + 1})`}
              checked={item.permission}
              onChange={(e) => update({ ...item, permission: e.target.checked })}
            />
            <TextField
              label={`${h.logoDate} ${i + 1}`}
              type="date"
              value={item.permissionDate ?? ""}
              onChange={(e) => update({ ...item, permissionDate: e.target.value })}
              error={problemText(errors[`content.logos[${i}].permissionDate`])}
            />
          </>
        )}
      />

      <h2 className="tp-subtitle">{h.closing}</h2>
      <TextField
        label={h.closingHeadline}
        value={closing.headline ?? ""}
        maxLength={120}
        onChange={(e) => set({ closing: { ...closing, headline: e.target.value } })}
        autoComplete="off"
      />
      <CtaField
        legend={h.closingButton}
        value={closing.cta}
        onChange={(cta) => set({ closing: { ...closing, cta } })}
      />
    </div>
  );
}
