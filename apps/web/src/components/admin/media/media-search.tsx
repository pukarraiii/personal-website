"use client";

import { useState, type FormEvent } from "react";
import { messages } from "../../../lib/i18n/messages";
import { SelectField } from "../../forms/select-field";
import { TextField } from "../../forms/text-field";

const m = messages.media;

/** Search and type filter. Runs when the Owner presses Search, not on every key. */
export function MediaSearch({
  onSearch,
  kinds,
}: {
  onSearch: (q: string, kind: string) => void;
  kinds?: readonly { value: string; label: string }[];
}) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(q.trim(), kind);
  };
  return (
    <form className="tp-filters" onSubmit={submit} role="search" aria-label={m.search}>
      <TextField
        label={m.search}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={m.searchPlaceholder}
        autoComplete="off"
        maxLength={100}
      />
      <SelectField
        label={m.kind}
        value={kind}
        onChange={(e) => setKind(e.target.value)}
        options={kinds ?? m.kinds}
      />
      <button type="submit" className="tp-btn tp-btn--secondary">
        {m.searchButton}
      </button>
    </form>
  );
}
