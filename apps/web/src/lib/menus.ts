import type { MenuKindName } from "@app/shared";

// What the menu routes return (FR-PGM-06, 07). The API owns the rules.
export interface MenuEntryRow {
  id: string;
  menu: MenuKindName;
  label: string;
  position: number;
  visible: boolean;
  target:
    | { kind: "content"; id: string; type: string; title: string; state: string }
    | { kind: "address"; url: string; external: boolean };
  warning: "target_unpublished" | "target_missing" | null;
}
