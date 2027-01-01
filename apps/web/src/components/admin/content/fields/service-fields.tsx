"use client";

import type { RichDoc } from "@app/shared";
import { useState } from "react";
import { messages } from "../../../../lib/i18n/messages";
import { CheckboxField } from "../../../forms/checkbox-field";
import { TextField } from "../../../forms/text-field";
import { MediaField } from "../../media/media-field";
import type { FieldsProps } from "../content-editor";
import { problemText } from "../problem-text";
import { RichTextEditor } from "../rich-text-editor";
import { RelatedPicker } from "./related-picker";
import { RepeatingList } from "./repeating-list";

const m = messages.content;
const s = m.service;

type Money = { amount: number; currency: string } | null | undefined;
type Step = { title: string; detail?: string | null };
type Faq = { question: string; answer: string };
const AUDIENCES = ["SME", "INDIVIDUAL", "ORGANISATION"] as const;

/** An amount and a currency code typed as text; the content holds them only when both are valid. */
function MoneyFields({
  amountLabel,
  currencyLabel,
  value,
  onChange,
  defaultCurrency,
}: {
  amountLabel: string;
  currencyLabel: string;
  value: Money;
  onChange: (next: Money) => void;
  defaultCurrency: string;
}) {
  const [amount, setAmount] = useState(value ? String(value.amount) : "");
  const [currency, setCurrency] = useState(value?.currency ?? defaultCurrency);
  const [shown, setShown] = useState(false);

  const push = (a: string, c: string) => {
    setShown(true);
    const n = Number(a);
    if (a.trim() === "") return onChange(null);
    if (Number.isFinite(n) && n > 0 && /^[A-Za-z]{3}$/.test(c.trim())) {
      onChange({ amount: n, currency: c.trim().toUpperCase() });
    }
  };
  const badAmount = shown && amount.trim() !== "" && !(Number(amount) > 0);
  const badCurrency = shown && amount.trim() !== "" && !/^[A-Za-z]{3}$/.test(currency.trim());
  return (
    <div className="tp-filters">
      <TextField
        label={amountLabel}
        inputMode="decimal"
        value={amount}
        onChange={(e) => {
          setAmount(e.target.value);
          push(e.target.value, currency);
        }}
        error={badAmount ? s.errAmount : undefined}
        autoComplete="off"
      />
      <TextField
        label={currencyLabel}
        hint={s.currencyHint}
        value={currency}
        maxLength={3}
        onChange={(e) => {
          setCurrency(e.target.value);
          push(amount, e.target.value);
        }}
        error={badCurrency ? s.errCurrency : undefined}
        autoComplete="off"
      />
    </div>
  );
}

// FR-SVC-*, FR-SVM-*: the fields of a service. Limits are the SRS's; the API checks them again.
export function ServiceFields({ content, onChange, errors }: FieldsProps) {
  const set = (patch: Record<string, unknown>) => onChange({ ...content, ...patch });
  const audience = (content["audience"] as string[] | undefined) ?? [];
  const image = content["image"] as { mediaId: string } | null | undefined;
  const short = String(content["shortDescription"] ?? "");

  return (
    <div className="tp-stack">
      <TextField
        label={s.shortDescription}
        hint={s.shortHint}
        value={short}
        maxLength={170}
        onChange={(e) => set({ shortDescription: e.target.value })}
        error={problemText(errors["content.shortDescription"])}
        autoComplete="off"
      />
      <RichTextEditor
        label={s.description}
        value={content["description"] as RichDoc | undefined}
        onChange={(doc) => set({ description: doc })}
        error={problemText(errors["content.description"])}
      />

      <fieldset className="tp-fieldset">
        <legend className="field__label">{s.priceHeading}</legend>
        <p className="tp-muted">{s.priceLead}</p>
        <MoneyFields
          amountLabel={s.amount}
          currencyLabel={s.currency}
          defaultCurrency="NPR"
          value={content["price"] as Money}
          onChange={(price) => set({ price })}
        />
        {content["price"] ? (
          <MoneyFields
            amountLabel={s.secondAmount}
            currencyLabel={s.secondCurrency}
            defaultCurrency="USD"
            value={content["secondPrice"] as Money}
            onChange={(secondPrice) => set({ secondPrice })}
          />
        ) : null}
        {errors["content.secondPrice"] ? (
          <p className="field__error">{problemText(errors["content.secondPrice"])}</p>
        ) : null}
      </fieldset>

      <RepeatingList<string>
        legend={s.outcomes}
        itemLabel={s.outcomeItem}
        items={(content["outcomes"] as string[] | undefined) ?? []}
        onChange={(outcomes) => set({ outcomes })}
        blank={() => ""}
        max={20}
        render={(item, update, i) => (
          <TextField
            label={`${s.outcomeItem} ${i + 1}`}
            value={item}
            maxLength={210}
            onChange={(e) => update(e.target.value)}
            autoComplete="off"
          />
        )}
      />
      <RepeatingList<string>
        legend={s.deliverables}
        itemLabel={s.deliverableItem}
        items={(content["deliverables"] as string[] | undefined) ?? []}
        onChange={(deliverables) => set({ deliverables })}
        blank={() => ""}
        max={20}
        render={(item, update, i) => (
          <TextField
            label={`${s.deliverableItem} ${i + 1}`}
            value={item}
            maxLength={210}
            onChange={(e) => update(e.target.value)}
            autoComplete="off"
          />
        )}
      />
      <RepeatingList<Step>
        legend={s.process}
        itemLabel={s.stepItem}
        items={(content["process"] as Step[] | undefined) ?? []}
        onChange={(process) => set({ process })}
        blank={() => ({ title: "", detail: "" })}
        max={12}
        render={(item, update, i) => (
          <>
            <TextField
              label={`${s.stepTitle} ${i + 1}`}
              value={item.title}
              maxLength={90}
              onChange={(e) => update({ ...item, title: e.target.value })}
              autoComplete="off"
            />
            <TextField
              label={`${s.stepDetail} ${i + 1}`}
              value={item.detail ?? ""}
              maxLength={310}
              onChange={(e) => update({ ...item, detail: e.target.value })}
              autoComplete="off"
            />
          </>
        )}
      />
      <RepeatingList<Faq>
        legend={s.faqs}
        itemLabel={s.faqItem}
        items={(content["faqs"] as Faq[] | undefined) ?? []}
        onChange={(faqs) => set({ faqs })}
        blank={() => ({ question: "", answer: "" })}
        max={20}
        render={(item, update, i) => (
          <>
            <TextField
              label={`${s.question} ${i + 1}`}
              value={item.question}
              maxLength={210}
              onChange={(e) => update({ ...item, question: e.target.value })}
              autoComplete="off"
            />
            <TextField
              label={`${s.answer} ${i + 1}`}
              value={item.answer}
              maxLength={1010}
              onChange={(e) => update({ ...item, answer: e.target.value })}
              autoComplete="off"
            />
          </>
        )}
      />

      <fieldset className="tp-fieldset">
        <legend className="field__label">{s.audience}</legend>
        {AUDIENCES.map((a) => (
          <CheckboxField
            key={a}
            label={s.audiences[a]!}
            checked={audience.includes(a)}
            onChange={() =>
              set({
                audience: audience.includes(a) ? audience.filter((x) => x !== a) : [...audience, a],
              })
            }
          />
        ))}
      </fieldset>

      <MediaField
        label={s.image}
        hint={s.imageHint}
        value={image?.mediaId ?? null}
        onChange={(id) => set({ image: id ? { mediaId: id } : null })}
      />
      <CheckboxField
        label={s.featured}
        hint={s.featuredHint}
        checked={content["featured"] === true}
        onChange={(e) => set({ featured: e.target.checked })}
      />

      <RelatedPicker
        legend={s.relatedProjects}
        type="PROJECT"
        max={12}
        selected={(content["relatedProjectIds"] as string[] | undefined) ?? []}
        onChange={(ids) => set({ relatedProjectIds: ids })}
        error={problemText(errors["content.relatedProjectIds"])}
      />
      <RelatedPicker
        legend={s.relatedTestimonials}
        type="TESTIMONIAL"
        max={12}
        selected={(content["relatedTestimonialIds"] as string[] | undefined) ?? []}
        onChange={(ids) => set({ relatedTestimonialIds: ids })}
        error={problemText(errors["content.relatedTestimonialIds"])}
      />
    </div>
  );
}
