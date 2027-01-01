"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { siteSettingSchema, type SiteSetting } from "@app/shared";
import { useForm } from "react-hook-form";
import { messages } from "../../../lib/i18n/messages";
import { SubmitButton } from "../../forms/submit-button";
import { TextField } from "../../forms/text-field";
import { MediaField } from "../media/media-field";
import { SettingsSection } from "./settings-section";
import { useSaveSetting } from "./use-save-setting";

const m = messages.settings;

// FR-SET-01: the site name.
export function SiteForm({ initial }: { initial: SiteSetting }) {
  const { pending, save, status, clearSaved } = useSaveSetting<SiteSetting>("site");
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({ resolver: zodResolver(siteSettingSchema), defaultValues: initial });

  const onSubmit = handleSubmit(async (values) => {
    const saved = await save(values);
    if (saved) reset(saved);
  });

  const code = errors.name?.message;
  return (
    <SettingsSection id="site" title={m.site.title} lead={m.site.lead}>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        <TextField
          label={m.site.name}
          autoComplete="off"
          error={
            code ? (code === "too_long" ? m.errors.tooLong : m.errors.nameRequired) : undefined
          }
          {...register("name", { onChange: clearSaved })}
        />
        <MediaField
          label={m.brandMark}
          hint={m.brandHint}
          value={watch("brandMark")?.mediaId ?? null}
          onChange={(id) => {
            clearSaved();
            setValue("brandMark", id ? { mediaId: id } : null);
          }}
        />
        <MediaField
          label={m.siteIcon}
          hint={m.brandHint}
          value={watch("siteIcon")?.mediaId ?? null}
          onChange={(id) => {
            clearSaved();
            setValue("siteIcon", id ? { mediaId: id } : null);
          }}
        />
        {status}
        <SubmitButton pending={pending} idle={m.save} busy={m.saving} />
      </form>
    </SettingsSection>
  );
}
