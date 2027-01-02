"use client";

import type { ContentType, RichDoc } from "@app/shared";
import { messages } from "../../../lib/i18n/messages";
import { problemText } from "./problem-text";
import { RichTextEditor } from "./rich-text-editor";
import type { FieldsProps } from "./content-editor";
import { ProjectFields } from "./fields/project-fields";
import { ServiceFields } from "./fields/service-fields";
import { TestimonialFields } from "./fields/testimonial-fields";

const m = messages.content;

/** Custom pages: a body of rich text (FR-PGM-05). More types register here as their editors land. */
function PageFields({ content, onChange, errors }: FieldsProps) {
  return (
    <RichTextEditor
      label={m.fieldLabels["content.body"]!}
      value={content["body"] as RichDoc | undefined}
      onChange={(doc) => onChange({ ...content, body: doc })}
      error={problemText(errors["content.body"])}
    />
  );
}

export const FIELD_EDITORS: Partial<Record<ContentType, (props: FieldsProps) => React.ReactNode>> =
  {
    PROJECT: (props) => <ProjectFields {...props} />,
    SERVICE: (props) => <ServiceFields {...props} />,
    TESTIMONIAL: (props) => <TestimonialFields {...props} />,
    PAGE: (props) => <PageFields {...props} />,
  };
