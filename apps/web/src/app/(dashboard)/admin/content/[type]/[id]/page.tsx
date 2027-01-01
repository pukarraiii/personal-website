import { contentTypeFromParam } from "@app/shared";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminFrame } from "../../../../../../components/admin/admin-frame";
import { ContentEditor } from "../../../../../../components/admin/content/content-editor";
import { RetryButton } from "../../../../../../components/auth/retry-button";
import { Notice } from "../../../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../../../lib/api/account";
import { EDITABLE_TYPES, type ContentItem } from "../../../../../../lib/content";
import { messages } from "../../../../../../lib/i18n/messages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: messages.content.types["PAGE"]!.one };

const m = messages.content;

// FR-CNT-02..13: one item in the editor.
export default async function ContentEditPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type: param, id } = await params;
  const type = contentTypeFromParam(param);
  if (!type || !EDITABLE_TYPES.includes(type)) notFound();

  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame account={null} title={m.types[type]!.one}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const result = await adminGet<ContentItem>(`/content/${encodeURIComponent(id)}`);
  if (result.status === "signed_out") redirect("/sign-in");
  if (result.status === "not_found" || result.status === "invalid") notFound();
  if (result.status === "ok" && result.data.type !== type) notFound();

  return (
    <AdminFrame account={account} title={m.types[type]!.one}>
      {result.status === "ok" ? (
        <ContentEditor initial={result.data} />
      ) : result.status === "forbidden" ? (
        <Notice tone="error" title={m.forbidden.title} />
      ) : (
        <div className="tp-stack">
          <Notice tone="error" problem={m.loadFailed} />
          <RetryButton />
        </div>
      )}
    </AdminFrame>
  );
}
