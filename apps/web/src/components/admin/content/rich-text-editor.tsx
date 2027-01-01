"use client";

import { safeHref, richTextLength, sanitizeRichText, type RichDoc } from "@app/shared";
import { Node, mergeAttributes } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { format, messages } from "../../../lib/i18n/messages";
import { TextField } from "../../forms/text-field";
import { MediaPicker } from "../media/media-picker";
import { Modal } from "../modal";

const m = messages.content.richText;

/**
 * A picture from the library, as a block. It holds only the library id (FR-MED-07): the address,
 * size and alternative text are looked up when the page is shown, so replacing the file or editing
 * its alternative text updates every place it is used.
 */
const LibraryPicture = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { mediaId: { default: null } };
  },
  parseHTML() {
    return [
      {
        tag: "div[data-media-id]",
        getAttrs: (el) => ({ mediaId: (el as HTMLElement).getAttribute("data-media-id") }),
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-media-id": node.attrs["mediaId"],
        class: "tp-rt-picture",
      }),
      m.pictureBlock,
    ];
  },
});

// FR-CNT-09: headings, lists, links, emphasis, quotations and pictures; nothing else can be made
// here, and the API rebuilds the saved document from the same allowlist.
function extensions() {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false,
      codeBlock: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: { openOnClick: false, autolink: false, HTMLAttributes: { rel: "noopener noreferrer" } },
    }),
    LibraryPicture,
  ];
}

// Character counting matches the API's count (readable text only).
const countOf = (json: unknown) => richTextLength(sanitizeRichText(json));

export function RichTextEditor({
  label,
  value,
  onChange,
  maxCharacters,
  error,
}: {
  label: string;
  value: RichDoc | undefined;
  onChange: (doc: RichDoc) => void;
  maxCharacters?: number;
  error?: string | undefined;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [pictureOpen, setPictureOpen] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: extensions(),
    content:
      value && value.content.length ? value : { type: "doc", content: [{ type: "paragraph" }] },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        class: "tp-rt-content",
      },
    },
    onUpdate: ({ editor: ed }) => onChange(sanitizeRichText(ed.getJSON())),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      h2: ed?.isActive("heading", { level: 2 }) ?? false,
      h3: ed?.isActive("heading", { level: 3 }) ?? false,
      bold: ed?.isActive("bold") ?? false,
      italic: ed?.isActive("italic") ?? false,
      bullets: ed?.isActive("bulletList") ?? false,
      numbers: ed?.isActive("orderedList") ?? false,
      quote: ed?.isActive("blockquote") ?? false,
      link: ed?.isActive("link") ?? false,
      count: ed ? countOf(ed.getJSON()) : 0,
    }),
  });

  if (!editor) return <div className="tp-rt" aria-busy="true" />;

  const button = (name: string, active: boolean | null, run: () => void) => (
    <button type="button" className="tp-rt-btn" aria-pressed={active ?? undefined} onClick={run}>
      {name}
    </button>
  );
  const chain = () => editor.chain().focus();
  const over = maxCharacters !== undefined && (state?.count ?? 0) > maxCharacters;

  return (
    <div className="tp-rt">
      <div className="field__label" id={`${label}-rt`}>
        {label}
      </div>
      <div role="toolbar" aria-label={m.toolbar} className="tp-rt-toolbar">
        {button(m.heading2, state?.h2 ?? false, () => chain().toggleHeading({ level: 2 }).run())}
        {button(m.heading3, state?.h3 ?? false, () => chain().toggleHeading({ level: 3 }).run())}
        {button(m.bold, state?.bold ?? false, () => chain().toggleBold().run())}
        {button(m.italic, state?.italic ?? false, () => chain().toggleItalic().run())}
        {button(m.bullets, state?.bullets ?? false, () => chain().toggleBulletList().run())}
        {button(m.numbers, state?.numbers ?? false, () => chain().toggleOrderedList().run())}
        {button(m.quote, state?.quote ?? false, () => chain().toggleBlockquote().run())}
        {state?.link
          ? button(m.unlink, null, () => chain().unsetLink().run())
          : button(m.link, null, () => setLinkOpen(true))}
        {button(m.picture, null, () => setPictureOpen(true))}
        {button(m.undo, null, () => chain().undo().run())}
        {button(m.redo, null, () => chain().redo().run())}
      </div>
      <EditorContent editor={editor} />
      {maxCharacters !== undefined ? (
        <p className={over ? "field__error" : "tp-muted"} aria-live="polite">
          {format(over ? m.charactersOver : m.characters, {
            n: String(state?.count ?? 0),
            max: String(maxCharacters),
          })}
        </p>
      ) : null}
      {error ? <p className="field__error">{error}</p> : null}

      {linkOpen ? (
        <LinkDialog
          onClose={() => setLinkOpen(false)}
          onApply={(href) => {
            chain().extendMarkRange("link").setLink({ href }).run();
            setLinkOpen(false);
          }}
        />
      ) : null}
      {pictureOpen ? (
        <MediaPicker
          onClose={() => setPictureOpen(false)}
          onPick={(picked) => {
            chain()
              .insertContent({ type: "image", attrs: { mediaId: picked.id } })
              .run();
            setPictureOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function LinkDialog({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply: (href: string) => void;
}) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const href = safeHref(value);
    if (!href) return setInvalid(true);
    onApply(href);
  };
  return (
    <Modal titleId="link-title" onEscape={onClose}>
      <h2 id="link-title" className="tp-subtitle">
        {m.linkTitle}
      </h2>
      <TextField
        label={m.linkField}
        hint={m.linkHint}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setInvalid(false);
        }}
        error={invalid ? m.linkInvalid : undefined}
        data-autofocus
        autoComplete="off"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="tp-actions">
        <button type="button" className="tp-btn" onClick={submit}>
          {m.linkApply}
        </button>
        <button type="button" className="tp-btn tp-btn--secondary" onClick={onClose}>
          {messages.content.cancel}
        </button>
      </div>
    </Modal>
  );
}
