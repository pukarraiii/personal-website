import type { RichBlock, RichDoc, RichInline, RichListItem } from "@app/shared";
import type { ReactNode } from "react";
import { messages } from "../../../lib/i18n/messages";

export interface ResolvedPicture {
  url: string;
  alt: string;
}

/**
 * Shows a stored rich-text document as React elements (FR-CNT-09). Nothing here writes HTML from
 * text: every piece is an element with its own props, so the content cannot add markup.
 * `pictures` maps library ids to their address and alternative text; a missing one shows a note.
 */
export function RichTextView({
  doc,
  pictures = {},
}: {
  doc: RichDoc | undefined;
  pictures?: Record<string, ResolvedPicture | undefined>;
}) {
  if (!doc) return null;
  return (
    <div className="tp-rt-view">
      {doc.content.map((block, i) => renderBlock(block, i, pictures))}
    </div>
  );
}

function renderInline(node: RichInline, key: number): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  let out: ReactNode = node.text;
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") out = <strong key={`b${key}`}>{out}</strong>;
    else if (mark.type === "italic") out = <em key={`i${key}`}>{out}</em>;
    else if (mark.type === "link") {
      const external = /^https?:/i.test(mark.attrs.href);
      out = (
        <a
          key={`a${key}`}
          href={mark.attrs.href}
          {...(external ? { rel: "noopener noreferrer", target: "_blank" } : {})}
        >
          {out}
        </a>
      );
    }
  }
  return <span key={key}>{out}</span>;
}

function renderItem(
  item: RichListItem,
  i: number,
  pictures: Record<string, ResolvedPicture | undefined>,
) {
  return <li key={i}>{item.content.map((b, j) => renderBlock(b, j, pictures))}</li>;
}

function renderBlock(
  block: RichBlock,
  key: number,
  pictures: Record<string, ResolvedPicture | undefined>,
): ReactNode {
  switch (block.type) {
    case "paragraph":
      return <p key={key}>{block.content?.map(renderInline)}</p>;
    case "heading":
      return block.attrs.level === 3 ? (
        <h3 key={key}>{block.content?.map(renderInline)}</h3>
      ) : (
        <h2 key={key}>{block.content?.map(renderInline)}</h2>
      );
    case "blockquote":
      return (
        <blockquote key={key}>
          {block.content.map((b, i) => renderBlock(b, i, pictures))}
        </blockquote>
      );
    case "bulletList":
      return <ul key={key}>{block.content.map((item, i) => renderItem(item, i, pictures))}</ul>;
    case "orderedList":
      return <ol key={key}>{block.content.map((item, i) => renderItem(item, i, pictures))}</ol>;
    case "image": {
      const picture = pictures[block.attrs.mediaId];
      return picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- files come from the storage provider
        <img key={key} src={picture.url} alt={picture.alt} />
      ) : (
        <p key={key} className="tp-muted">
          {messages.content.previewImage}
        </p>
      );
    }
  }
}
