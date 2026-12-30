"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { contactSettingSchema, type ContactSetting } from "@app/shared";
import { useFieldArray, useForm } from "react-hook-form";
import { format, messages } from "../../../lib/i18n/messages";
import { SubmitButton } from "../../forms/submit-button";
import { TextField } from "../../forms/text-field";
import { SettingsSection } from "./settings-section";
import { useSaveSetting } from "./use-save-setting";

const m = messages.settings;
const MAX_LINKS = 10;
const blank = (value: string | null) => value ?? "";

const fieldMessage: Record<string, string> = {
  invalid: m.errors.generic,
  too_long: m.errors.tooLong,
  required: m.errors.labelRequired,
  https_only: m.errors.httpsOnly,
};

// FR-SET-02: contact details and social links shown publicly. Everything starts empty.
export function ContactForm({ initial }: { initial: ContactSetting }) {
  const { pending, save, status, clearSaved } = useSaveSetting<ContactSetting>("contact");
  const toForm = (value: ContactSetting) => ({
    email: blank(value.email),
    phone: blank(value.phone),
    location: blank(value.location),
    social: value.social,
  });
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(contactSettingSchema), defaultValues: toForm(initial) });
  const links = useFieldArray({ control, name: "social" });

  const onSubmit = handleSubmit(async (values) => {
    const saved = await save(values);
    if (saved) reset(toForm(saved));
  });

  const change = { onChange: clearSaved };
  return (
    <SettingsSection id="contact" title={m.contact.title} lead={m.contact.lead}>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        <TextField
          label={m.contact.email}
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email ? m.errors.email : undefined}
          {...register("email", change)}
        />
        <TextField
          label={m.contact.phone}
          type="tel"
          autoComplete="off"
          error={errors.phone ? m.errors.phone : undefined}
          {...register("phone", change)}
        />
        <TextField
          label={m.contact.location}
          autoComplete="off"
          error={errors.location ? m.errors.tooLong : undefined}
          {...register("location", change)}
        />

        <fieldset className="tp-fieldset">
          <legend className="field__label">{m.contact.social}</legend>
          {links.fields.length === 0 ? <p className="tp-muted">{m.contact.none}</p> : null}
          {links.fields.map((field, index) => {
            const row = errors.social?.[index];
            const urlCode = row?.url?.message;
            return (
              <div key={field.id} className="tp-linkrow">
                <TextField
                  label={`${m.contact.linkLabel} ${index + 1}`}
                  autoComplete="off"
                  error={
                    row?.label
                      ? (fieldMessage[row.label.message ?? ""] ?? m.errors.generic)
                      : undefined
                  }
                  {...register(`social.${index}.label` as const, change)}
                />
                <TextField
                  label={`${m.contact.linkUrl} ${index + 1}`}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  error={urlCode ? (fieldMessage[urlCode] ?? m.errors.url) : undefined}
                  {...register(`social.${index}.url` as const, change)}
                />
                <button
                  type="button"
                  className="tp-btn tp-btn--secondary tp-btn--small tp-btn--inline"
                  onClick={() => {
                    links.remove(index);
                    clearSaved();
                  }}
                >
                  {format(m.contact.remove, { number: String(index + 1) })}
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="tp-btn tp-btn--secondary tp-btn--inline"
            disabled={links.fields.length >= MAX_LINKS}
            onClick={() => {
              links.append({ label: "", url: "" });
              clearSaved();
            }}
          >
            {m.contact.add}
          </button>
        </fieldset>

        {status}
        <SubmitButton pending={pending} idle={m.save} busy={m.saving} />
      </form>
    </SettingsSection>
  );
}
