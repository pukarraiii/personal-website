"use client";

import type { ContentType, RichDoc } from "@app/shared";
import { messages } from "../../../lib/i18n/messages";
import { problemText } from "./problem-text";
import { RichTextEditor } from "./rich-text-editor";
import type { FieldsProps } from "./content-editor";
import { HomeFields } from "./fields/home-fields";
import { PageMenuPlaces } from "./fields/page-menu-places";
import { ProfileFields } from "./fields/profile-fields";
import { ProjectFields } from "./fields/project-fields";
import { SeoFields } from "./fields/seo-fields";
import { ServiceFields } from "./fields/service-fields";
import { TestimonialFields } from "./fields/testimonial-fields";

const m = messages.content;

/** Custom pages: a body of rich text (FR-PGM-05). More types register here as their editors land. */
function PageFields(props: FieldsProps) {
  const { content, onChange, errors, item } = props;
  // The locked Home page has its own fields (FR-HOM-*).
  if (item.system) {
    const hero = (content["hero"] ?? {}) as { statement?: string | null };
    return (
      <div className="tp-stack">
        <HomeFields {...props} />
        <SeoFields {...props} defaultDescription={hero.statement ?? ""} />
      </div>
    );
  }
  return (
    <div className="tp-stack">
      <RichTextEditor
        label={m.fieldLabels["content.body"]!}
        value={content["body"] as RichDoc | undefined}
        onChange={(doc) => onChange({ ...content, body: doc })}
        error={problemText(errors["content.body"])}
      />
      <SeoFields {...props} defaultDescription="" />
      <PageMenuPlaces itemId={item.id} title={item.title} />
    </div>
  );
}

export const FIELD_EDITORS: Partial<Record<ContentType, (props: FieldsProps) => React.ReactNode>> =
  {
    PROJECT: (props) => (
      <div className="tp-stack">
        <ProjectFields {...props} />
        <SeoFields {...props} defaultDescription={String(props.content["summary"] ?? "")} />
      </div>
    ),
    SERVICE: (props) => (
      <div className="tp-stack">
        <ServiceFields {...props} />
        <SeoFields
          {...props}
          defaultDescription={String(props.content["shortDescription"] ?? "")}
        />
      </div>
    ),
    TESTIMONIAL: (props) => <TestimonialFields {...props} />,
    PROFILE_ENTRY: (props) => <ProfileFields {...props} />,
    PAGE: (props) => <PageFields {...props} />,
  };
