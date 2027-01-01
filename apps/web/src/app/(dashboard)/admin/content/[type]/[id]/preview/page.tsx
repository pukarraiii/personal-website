import { contentTypeFromParam, type RichDoc } from "@app/shared";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminFrame } from "../../../../../../../components/admin/admin-frame";
import {
  RichTextView,
  type ResolvedPicture,
} from "../../../../../../../components/admin/content/rich-text-view";
import { Notice } from "../../../../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../../../../lib/api/account";
import type { ContentItem } from "../../../../../../../lib/content";
import { messages } from "../../../../../../../lib/i18n/messages";
import type { MediaItem } from "../../../../../../../lib/media";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: messages.content.previewTitle,
  robots: { index: false },
};

const m = messages.content;

// FR-CNT-03: the working copy as it will read, behind the sign-in (the API checks the session).
// The full public layout arrives with the public site (Phase 5); this shows the words and pictures.
export default async function PreviewPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type: param, id } = await params;
  const type = contentTypeFromParam(param);
  if (!type) notFound();
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status !== "ok") redirect("/admin");

  const result = await adminGet<ContentItem>(`/content/${encodeURIComponent(id)}/preview`);
  if (result.status === "signed_out") redirect("/sign-in");
  if (result.status !== "ok" || result.data.type !== type) notFound();
  const item = result.data;

  const body = (item.content["body"] ?? item.content["description"]) as RichDoc | undefined;
  const ids = new Set<string>();
  const collect = (nodes: unknown) => {
    if (!Array.isArray(nodes)) return;
    for (const n of nodes as Record<string, unknown>[]) {
      const attrs = n["attrs"] as { mediaId?: string } | undefined;
      if (n["type"] === "image" && attrs?.mediaId) ids.add(attrs.mediaId);
      collect(n["content"]);
    }
  };
  collect(body?.content);
  const pictures: Record<string, ResolvedPicture | undefined> = {};
  await Promise.all(
    [...ids].map(async (mediaId) => {
      const found = await adminGet<{ item: MediaItem }>(`/media/${mediaId}`);
      if (found.status === "ok") {
        const media = found.data.item;
        pictures[mediaId] = { url: media.url, alt: media.decorative ? "" : (media.altText ?? "") };
      }
    }),
  );

  return (
    <AdminFrame account={account} title={m.previewTitle}>
      <div className="tp-stack">
        <Notice tone="info" title={m.previewNote} />
        <article>
          <h2>{item.title}</h2>
          <RichTextView doc={body} pictures={pictures} />
        </article>
      </div>
    </AdminFrame>
  );
}
