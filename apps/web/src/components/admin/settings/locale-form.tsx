"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { localeSettingSchema, WEEKDAYS, type LocaleSetting } from "@app/shared";
import { useForm } from "react-hook-form";
import { messages } from "../../../lib/i18n/messages";
import { CheckboxField } from "../../forms/checkbox-field";
import { Notice } from "../../forms/notice";
import { SubmitButton } from "../../forms/submit-button";
import { TextField } from "../../forms/text-field";
import { SettingsSection } from "./settings-section";
import { useSaveSetting } from "./use-save-setting";

const m = messages.settings;

function timeZones(): string[] {
  const list = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  return typeof list === "function" ? list("timeZone") : [];
}

// FR-SET-06: time zone, working days and maintenance mode.
export function LocaleForm({ initial }: { initial: LocaleSetting }) {
  const { pending, save, status, clearSaved } = useSaveSetting<LocaleSetting>("locale");
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm({ resolver: zodResolver(localeSettingSchema), defaultValues: initial });

  const onSubmit = handleSubmit(async (values) => {
    const saved = await save(values);
    if (saved) reset(saved);
  });

  const change = { onChange: clearSaved };
  const maintenance = watch("maintenanceMode");
  return (
    <SettingsSection id="locale" title={m.locale.title} lead={m.locale.lead}>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        <TextField
          label={m.locale.timeZone}
          hint={m.locale.timeZoneHint}
          list="time-zones"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.timeZone ? m.errors.timeZone : undefined}
          {...register("timeZone", change)}
        />
        <datalist id="time-zones">
          {timeZones().map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>

        <fieldset className="tp-fieldset">
          <legend className="field__label">{m.locale.workingDays}</legend>
          {WEEKDAYS.map((day) => (
            <CheckboxField
              key={day}
              label={m.weekdays[day] ?? day}
              value={day}
              {...register("workingDays", change)}
            />
          ))}
        </fieldset>

        <CheckboxField
          label={m.locale.maintenance}
          hint={m.locale.maintenanceHint}
          {...register("maintenanceMode", change)}
        />
        {maintenance ? <Notice tone="warning" title={m.locale.maintenanceOn} /> : null}

        {status}
        <SubmitButton pending={pending} idle={m.save} busy={m.saving} />
      </form>
    </SettingsSection>
  );
}
