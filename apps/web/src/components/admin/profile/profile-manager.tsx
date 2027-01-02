"use client";

import { PROFILE_SECTIONS, type ProfileSection } from "@app/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import type { ContentItem } from "../../../lib/content";
import { messages } from "../../../lib/i18n/messages";
import { CheckboxField } from "../../forms/checkbox-field";
import { Notice } from "../../forms/notice";
import { TextField } from "../../forms/text-field";

const p = messages.content.profile;
const m = messages.content;

const kindOf = (item: ContentItem) => String(item.content["kind"] ?? "");

// FR-PFM-01..03, FR-ABT-*: the Profile screen. Each section lists its entries, lets the Owner add
// and reorder them, and hides the whole section from the About page. Hiding is saved straight away.
export function ProfileManager({
  initialItems,
  initialHidden,
}: {
  initialItems: ContentItem[];
  initialHidden: ProfileSection[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [hidden, setHidden] = useState(initialHidden);
  const [names, setNames] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [problem, setProblem] = useState<{ title: string; detail?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const r = await adminRequest<{ items: ContentItem[] }>(
      "GET",
      "/content?type=PROFILE_ENTRY&sort=order&limit=100",
    );
    if (r.ok) setItems(r.data.items.filter((i) => i.state !== "TRASH"));
  };

  // The box changes at once; it goes back if the save fails, so it never shows what is not saved.
  const setShown = async (section: ProfileSection, shown: boolean) => {
    const previous = hidden;
    const next = shown ? hidden.filter((s) => s !== section) : [...hidden, section];
    setHidden(next);
    setProblem(null);
    setNotice(null);
    const result = await adminRequest("PUT", "/settings/profile", { hidden: next });
    if (!result.ok) {
      setHidden(previous);
      return setProblem(p.saveFailed);
    }
    setNotice({ tone: "success", text: p.saved });
  };

  const add = async (event: FormEvent, section: ProfileSection) => {
    event.preventDefault();
    const single = Boolean(p.sections[section]?.single);
    const title = single ? p.aboutTitle : (names[section] ?? "").trim();
    if (!title) return setProblem(p.createFailed);
    setBusy(true);
    setProblem(null);
    const result = await adminRequest<ContentItem>("POST", "/content", {
      type: "PROFILE_ENTRY",
      title,
      content: { kind: section },
    });
    setBusy(false);
    if (!result.ok) return setProblem(p.createFailed);
    router.push(`/admin/content/profile-entry/${result.data.id}`);
  };

  const move = async (section: ProfileSection, index: number, delta: -1 | 1) => {
    const inKind = items.filter((i) => kindOf(i) === section);
    const a = inKind[index];
    const b = inKind[index + delta];
    if (!a || !b) return;
    const ids = items.map((i) => i.id);
    const x = ids.indexOf(a.id);
    const y = ids.indexOf(b.id);
    [ids[x], ids[y]] = [ids[y]!, ids[x]!];
    setProblem(null);
    const result = await adminRequest("POST", "/content/reorder", { type: "PROFILE_ENTRY", ids });
    if (!result.ok) return setProblem(p.moveFailed);
    await reload();
  };

  return (
    <div className="tp-stack">
      <p className="tp-muted" style={{ marginTop: -16 }}>
        {p.lead}
      </p>
      <div aria-live="polite" className="tp-stack">
        {notice ? <Notice tone={notice.tone} title={notice.text} /> : null}
        {problem ? <Notice tone="error" problem={problem} /> : null}
      </div>
      {PROFILE_SECTIONS.map((section) => {
        const labels = p.sections[section]!;
        const list = items.filter((i) => kindOf(i) === section);
        const isHidden = hidden.includes(section);
        return (
          <section key={section} className="tp-stack" aria-labelledby={`sec-${section}`}>
            <h2 id={`sec-${section}`} className="tp-subtitle">
              {labels.name}
            </h2>
            <CheckboxField
              label={`${p.show}: ${labels.name}`}
              checked={!isHidden}
              onChange={(e) => void setShown(section, e.target.checked)}
              hint={isHidden ? p.hiddenNote : undefined}
            />
            {list.length === 0 ? <p className="tp-muted">{p.emptySection}</p> : null}
            {list.length > 0 ? (
              <ul className="tp-repeat">
                {list.map((item, index) => (
                  <li key={item.id} className="tp-repeat__item">
                    <div className="tp-media-row">
                      <Link href={`/admin/content/profile-entry/${item.id}`}>{item.title}</Link>
                      <span className="tp-muted">{m.states[item.state]}</span>
                      {!labels.single ? (
                        <>
                          <button
                            type="button"
                            className="tp-btn tp-btn--secondary tp-btn--small"
                            disabled={index === 0}
                            onClick={() => void move(section, index, -1)}
                          >
                            {p.moveUp}
                            <span className="tp-visually-hidden"> {item.title}</span>
                          </button>
                          <button
                            type="button"
                            className="tp-btn tp-btn--secondary tp-btn--small"
                            disabled={index === list.length - 1}
                            onClick={() => void move(section, index, 1)}
                          >
                            {p.moveDown}
                            <span className="tp-visually-hidden"> {item.title}</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {labels.single && list.length > 0 ? null : (
              <form className="tp-stack" onSubmit={(e) => void add(e, section)} noValidate>
                {labels.single ? null : (
                  <TextField
                    label={labels.newLabel!}
                    value={names[section] ?? ""}
                    maxLength={150}
                    onChange={(e) => setNames({ ...names, [section]: e.target.value })}
                    autoComplete="off"
                  />
                )}
                <div>
                  <button type="submit" className="tp-btn" disabled={busy}>
                    {labels.single ? p.setUpAbout : labels.add}
                  </button>
                </div>
              </form>
            )}
          </section>
        );
      })}
    </div>
  );
}
