"use client";

import { MENU_KINDS, MENU_LABEL_MAX, type MenuKindName } from "@app/shared";
import { useEffect, useState } from "react";
import { adminRequest } from "../../../../lib/api/admin-client";
import type { MenuEntryRow } from "../../../../lib/menus";
import { messages } from "../../../../lib/i18n/messages";
import { CheckboxField } from "../../../forms/checkbox-field";
import { Notice } from "../../../forms/notice";

const t = messages.content.pageMenu;

// FR-PGM-05: menu placement for a custom page. Each box adds or removes this page's entry in that
// menu straight away; the wording of the entry is edited on the Menus screen.
export function PageMenuPlaces({ itemId, title }: { itemId: string; title: string }) {
  const [entries, setEntries] = useState<MenuEntryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<MenuKindName | null>(null);

  useEffect(() => {
    let live = true;
    void adminRequest<{ entries: MenuEntryRow[] }>("GET", "/menus").then((r) => {
      if (!live) return;
      if (r.ok) setEntries(r.data.entries);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const mine = (menu: MenuKindName) =>
    entries?.find((e) => e.menu === menu && e.target.kind === "content" && e.target.id === itemId);

  const toggle = async (menu: MenuKindName, on: boolean) => {
    setBusy(menu);
    setFailed(false);
    const existing = mine(menu);
    const result = on
      ? await adminRequest<MenuEntryRow>("POST", "/menus", {
          menu,
          label: [...title.trim()].slice(0, MENU_LABEL_MAX).join("") || "Page",
          contentId: itemId,
        })
      : existing
        ? await adminRequest("DELETE", `/menus/${existing.id}`)
        : null;
    setBusy(null);
    if (!result || !result.ok) return setFailed(true);
    if (on) setEntries((list) => [...(list ?? []), (result as { data: MenuEntryRow }).data]);
    else setEntries((list) => (list ?? []).filter((e) => e.id !== existing?.id));
  };

  return (
    <fieldset className="tp-fieldset">
      <legend className="field__label">{t.heading}</legend>
      <p className="field__hint">{t.lead}</p>
      {MENU_KINDS.map((menu) => {
        const entry = mine(menu);
        return (
          <div key={menu}>
            <CheckboxField
              label={t[menu]}
              checked={Boolean(entry)}
              disabled={entries === null || busy !== null}
              onChange={(e) => void toggle(menu, e.target.checked)}
            />
            {entry?.warning === "target_unpublished" ? (
              <p className="field__hint" style={{ marginLeft: 36 }}>
                {t.notPublished}
              </p>
            ) : null}
          </div>
        );
      })}
      <div aria-live="polite">{failed ? <Notice tone="error" problem={t.failed} /> : null}</div>
    </fieldset>
  );
}
