"use client";

import { navigationSettingSchema, type NavigationSetting } from "@app/shared";
import { useState, type FormEvent } from "react";
import { messages } from "../../../lib/i18n/messages";
import { SubmitButton } from "../../forms/submit-button";
import { TextField } from "../../forms/text-field";
import { SettingsSection } from "./settings-section";
import { useSaveSetting } from "./use-save-setting";

const m = messages.settings;

// FR-NAV-10: the one header button, with its text and where it goes. Empty means no button.
export function NavigationForm({ initial }: { initial: NavigationSetting }) {
  const { pending, save, status, clearSaved } = useSaveSetting<NavigationSetting>("navigation");
  const [label, setLabel] = useState(initial.cta?.label ?? "");
  const [target, setTarget] = useState(initial.cta?.target ?? "");
  const [errors, setErrors] = useState<{ label?: string; target?: string }>({});

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const empty = label.trim() === "" && target.trim() === "";
    const value = { cta: empty ? null : { label, target } };
    const parsed = navigationSettingSchema.safeParse(value);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[2] === "target") next.target = m.navigation.errTarget;
        else next.label = m.navigation.errLabel;
      }
      return setErrors(next);
    }
    setErrors({});
    const saved = await save(parsed.data);
    if (saved) {
      setLabel(saved.cta?.label ?? "");
      setTarget(saved.cta?.target ?? "");
    }
  };

  return (
    <SettingsSection id="navigation" title={m.navigation.title} lead={m.navigation.lead}>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        <TextField
          label={m.navigation.label}
          hint={m.navigation.labelHint}
          value={label}
          maxLength={30}
          onChange={(e) => {
            setLabel(e.target.value);
            clearSaved();
          }}
          error={errors.label}
          autoComplete="off"
        />
        <TextField
          label={m.navigation.target}
          hint={m.navigation.targetHint}
          value={target}
          maxLength={500}
          onChange={(e) => {
            setTarget(e.target.value);
            clearSaved();
          }}
          error={errors.target}
          autoComplete="off"
        />
        {status}
        <SubmitButton pending={pending} idle={m.save} busy={m.saving} />
      </form>
    </SettingsSection>
  );
}
