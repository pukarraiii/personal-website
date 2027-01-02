"use client";

import { MENU_KINDS, MENU_LABEL_MAX, linkTargetSchema, type MenuKindName } from "@app/shared";
import { useEffect, useState, type FormEvent } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import type { ContentItem } from "../../../lib/content";
import { format, messages } from "../../../lib/i18n/messages";
import type { MenuEntryRow } from "../../../lib/menus";
import { CheckboxField } from "../../forms/checkbox-field";
import { Notice } from "../../forms/notice";
import { SelectField } from "../../forms/select-field";
import { TextField } from "../../forms/text-field";
import { Modal } from "../modal";

const t = messages.content.menus;

// FR-PGM-06, 07, FR-NAV-*: the main and footer menus. Entries are renamed, shown or hidden,
// reordered with buttons and removed. An entry whose page is not published is marked; the API
// hides it from visitors on its own.
export function MenuManager({ initial }: { initial: MenuEntryRow[] }) {
  const [entries, setEntries] = useState(initial);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<MenuEntryRow | null>(null);
  const [targets, setTargets] = useState<ContentItem[]>([]);
  const [form, setForm] = useState({
    menu: "PRIMARY" as MenuKindName,
    label: "",
    kind: "content",
    item: "",
    url: "",
  });
  const [errors, setErrors] = useState<{ label?: string; item?: string; url?: string }>({});
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let live = true;
    void Promise.all(
      (["PAGE", "SERVICE", "PROJECT"] as const).map((type) =>
        adminRequest<{ items: ContentItem[] }>("GET", `/content?type=${type}&sort=title&limit=100`),
      ),
    ).then((results) => {
      if (!live) return;
      setTargets(
        results.flatMap((r) => (r.ok ? r.data.items.filter((i) => i.state !== "TRASH") : [])),
      );
    });
    return () => {
      live = false;
    };
  }, []);

  const reload = async () => {
    const r = await adminRequest<{ entries: MenuEntryRow[] }>("GET", "/menus");
    if (r.ok) setEntries(r.data.entries);
  };

  const run = async (work: () => ReturnType<typeof adminRequest>, done: string) => {
    setNotice(null);
    setFailed(false);
    const result = await work();
    if (!result.ok) return setFailed(true);
    setNotice({ tone: "success", text: done });
    await reload();
  };

  const move = (menu: MenuKindName, index: number, delta: -1 | 1) => {
    const ids = entries.filter((e) => e.menu === menu).map((e) => e.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void run(() => adminRequest("POST", "/menus/reorder", { menu, ids }), t.changed);
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    const label = form.label.trim();
    if (!label || [...label].length > MENU_LABEL_MAX) next.label = t.errLabel;
    if (form.kind === "content" && !form.item) next.item = t.errItem;
    if (form.kind === "address" && !linkTargetSchema.safeParse(form.url).success)
      next.url = t.errAddress;
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setAdding(true);
    setNotice(null);
    setFailed(false);
    const result = await adminRequest("POST", "/menus", {
      menu: form.menu,
      label,
      ...(form.kind === "content" ? { contentId: form.item } : { url: form.url.trim() }),
    });
    setAdding(false);
    if (!result.ok) return setFailed(true);
    setForm({ ...form, label: "", item: "", url: "" });
    setNotice({ tone: "success", text: t.added });
    await reload();
  };

  return (
    <div className="tp-stack">
      <p className="tp-muted" style={{ marginTop: -16 }}>
        {t.lead}
      </p>
      <div aria-live="polite" className="tp-stack">
        {notice ? <Notice tone={notice.tone} title={notice.text} /> : null}
        {failed ? <Notice tone="error" problem={t.failed} /> : null}
      </div>

      {MENU_KINDS.map((menu) => {
        const list = entries.filter((e) => e.menu === menu);
        return (
          <section key={menu} className="tp-stack" aria-labelledby={`menu-${menu}`}>
            <h2 id={`menu-${menu}`} className="tp-subtitle">
              {t[menu]}
            </h2>
            {list.length === 0 ? <p className="tp-muted">{t.empty}</p> : null}
            <ul className="tp-repeat">
              {list.map((entry, index) => {
                const draft = labels[entry.id] ?? entry.label;
                return (
                  <li key={entry.id} className="tp-repeat__item">
                    <div className="tp-stack">
                      <TextField
                        label={`${t.label}: ${entry.label}`}
                        hint={t.labelHint}
                        value={draft}
                        maxLength={MENU_LABEL_MAX}
                        onChange={(e) => setLabels({ ...labels, [entry.id]: e.target.value })}
                        autoComplete="off"
                      />
                      <p className="tp-muted">
                        {entry.target.kind === "content"
                          ? format(t.targetContent, { name: entry.target.title })
                          : format(t.targetAddress, { url: entry.target.url })}
                        {entry.target.kind === "address" && entry.target.external
                          ? ` (${t.external})`
                          : ""}
                      </p>
                      {entry.warning ? (
                        <p className="field__error" role="status">
                          {t.warnings[entry.warning]}
                        </p>
                      ) : null}
                      <CheckboxField
                        label={`${t.visible}: ${entry.label}`}
                        checked={entry.visible}
                        onChange={(e) =>
                          void run(
                            () =>
                              adminRequest("PATCH", `/menus/${entry.id}`, {
                                visible: e.target.checked,
                              }),
                            t.changed,
                          )
                        }
                      />
                      <div className="tp-media-row">
                        <button
                          type="button"
                          className="tp-btn tp-btn--secondary tp-btn--small"
                          disabled={draft.trim() === "" || draft.trim() === entry.label}
                          onClick={() =>
                            void run(
                              () =>
                                adminRequest("PATCH", `/menus/${entry.id}`, {
                                  label: draft.trim(),
                                }),
                              t.changed,
                            ).then(() => setLabels(({ [entry.id]: _, ...rest }) => rest))
                          }
                        >
                          {t.renameSave}
                          <span className="tp-visually-hidden"> {entry.label}</span>
                        </button>
                        <button
                          type="button"
                          className="tp-btn tp-btn--secondary tp-btn--small"
                          disabled={index === 0}
                          onClick={() => move(menu, index, -1)}
                        >
                          {t.moveUp}
                          <span className="tp-visually-hidden"> {entry.label}</span>
                        </button>
                        <button
                          type="button"
                          className="tp-btn tp-btn--secondary tp-btn--small"
                          disabled={index === list.length - 1}
                          onClick={() => move(menu, index, 1)}
                        >
                          {t.moveDown}
                          <span className="tp-visually-hidden"> {entry.label}</span>
                        </button>
                        <button
                          type="button"
                          className="tp-btn tp-btn--secondary tp-btn--small"
                          onClick={() => setRemoving(entry)}
                        >
                          {t.remove}
                          <span className="tp-visually-hidden"> {entry.label}</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <form className="tp-stack" onSubmit={add} noValidate aria-labelledby="menu-add">
        <h2 id="menu-add" className="tp-subtitle">
          {t.addHeading}
        </h2>
        <SelectField
          label={t.addMenu}
          value={form.menu}
          onChange={(e) => setForm({ ...form, menu: e.target.value as MenuKindName })}
          options={MENU_KINDS.map((menu) => ({ value: menu, label: t[menu] }))}
        />
        <TextField
          label={t.label}
          hint={t.labelHint}
          value={form.label}
          maxLength={MENU_LABEL_MAX}
          onChange={(e) => setForm({ ...form, label: e.target.value })}
          error={errors.label}
          autoComplete="off"
        />
        <SelectField
          label={t.addKind}
          value={form.kind}
          onChange={(e) => setForm({ ...form, kind: e.target.value })}
          options={[
            { value: "content", label: t.kindContent },
            { value: "address", label: t.kindAddress },
          ]}
        />
        {form.kind === "content" ? (
          <SelectField
            label={t.item}
            value={form.item}
            onChange={(e) => setForm({ ...form, item: e.target.value })}
            error={errors.item}
            options={[
              { value: "", label: t.itemChoose },
              ...targets.map((i) => ({
                value: i.id,
                label: `${messages.content.types[i.type]?.one ?? i.type}: ${i.title}`,
              })),
            ]}
          />
        ) : (
          <TextField
            label={t.address}
            hint={t.addressHint}
            value={form.url}
            maxLength={500}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
            error={errors.url}
            autoComplete="off"
          />
        )}
        <div>
          <button
            type="submit"
            className="tp-btn"
            disabled={adding}
            aria-busy={adding || undefined}
          >
            {adding ? t.adding : t.add}
          </button>
        </div>
      </form>

      {removing ? (
        <Modal titleId="remove-entry-title" onEscape={() => setRemoving(null)}>
          <h2 id="remove-entry-title" className="tp-subtitle">
            {format(t.removeTitle, { name: removing.label })}
          </h2>
          <p className="tp-muted">{t.removeDetail}</p>
          <div className="tp-media-row">
            <button
              type="button"
              className="tp-btn"
              data-autofocus
              onClick={() => {
                const entry = removing;
                setRemoving(null);
                void run(() => adminRequest("DELETE", `/menus/${entry.id}`), t.removed);
              }}
            >
              {t.removeConfirm}
            </button>
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              onClick={() => setRemoving(null)}
            >
              {t.cancel}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
