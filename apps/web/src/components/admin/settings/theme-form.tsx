"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { contrastWarnings, THEME_FONTS, themeSettingSchema, type ThemeSetting } from "@app/shared";
import { useForm } from "react-hook-form";
import { format, messages } from "../../../lib/i18n/messages";
import { Notice } from "../../forms/notice";
import { SelectField } from "../../forms/select-field";
import { SubmitButton } from "../../forms/submit-button";
import { TextField } from "../../forms/text-field";
import { SettingsSection } from "./settings-section";
import { useSaveSetting } from "./use-save-setting";

const m = messages.settings;
const FONT_OPTIONS = THEME_FONTS.map((font) => ({ value: font.id, label: font.label }));
const blank = (value: string | null) => value ?? "";

// FR-SET-01 (colours, typeface), FR-SET-07 (a warning, never a block, for hard-to-read colours).
// Colours start empty: the Owner has not supplied a palette (OI-02), so the theme's own are used.
export function ThemeForm({ initial }: { initial: ThemeSetting }) {
  const { pending, save, status, clearSaved } = useSaveSetting<ThemeSetting>("theme");
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(themeSettingSchema),
    defaultValues: {
      accent: blank(initial.accent),
      background: blank(initial.background),
      text: blank(initial.text),
      fontId: initial.fontId,
    },
  });

  // Live: only a complete, valid set of colours can be judged.
  const parsed = themeSettingSchema.safeParse(watch());
  const colours = parsed.success ? parsed.data : null;
  const warnings = colours ? contrastWarnings(colours) : [];

  const onSubmit = handleSubmit(async (values) => {
    const saved = await save(values);
    if (saved) {
      reset({
        accent: blank(saved.accent),
        background: blank(saved.background),
        text: blank(saved.text),
        fontId: saved.fontId,
      });
    }
  });

  const colourError = (name: "accent" | "background" | "text") =>
    errors[name] ? m.errors.colour : undefined;
  const change = { onChange: clearSaved };

  return (
    <SettingsSection id="theme" title={m.theme.title} lead={m.theme.lead}>
      <form className="tp-stack" onSubmit={onSubmit} noValidate>
        <TextField
          label={m.theme.accent}
          hint={m.theme.colourHint}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          error={colourError("accent")}
          {...register("accent", change)}
        />
        <TextField
          label={m.theme.background}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          error={colourError("background")}
          {...register("background", change)}
        />
        <TextField
          label={m.theme.text}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          error={colourError("text")}
          {...register("text", change)}
        />
        <SelectField label={m.theme.font} options={FONT_OPTIONS} {...register("fontId", change)} />

        <div
          className="tp-preview"
          role="group"
          aria-label={m.theme.previewTitle}
          style={{
            ...(colours?.background ? { background: colours.background } : {}),
            ...(colours?.text ? { color: colours.text } : {}),
          }}
        >
          <p>{m.theme.previewText}</p>
          <p style={colours?.accent ? { color: colours.accent } : { color: "var(--accent)" }}>
            <u>{m.theme.previewLink}</u>
          </p>
        </div>

        <div aria-live="polite">
          {warnings.length > 0 ? (
            <Notice tone="warning" title={m.theme.warningTitle}>
              <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
                {warnings.map((w) => (
                  <li key={w.pair}>
                    {format(
                      w.pair === "text-on-background"
                        ? m.theme.textOnBackground
                        : m.theme.accentOnBackground,
                      { ratio: w.ratio.toFixed(2) },
                    )}
                  </li>
                ))}
              </ul>
            </Notice>
          ) : null}
        </div>
        {status}
        <SubmitButton pending={pending} idle={m.save} busy={m.saving} />
      </form>
    </SettingsSection>
  );
}
