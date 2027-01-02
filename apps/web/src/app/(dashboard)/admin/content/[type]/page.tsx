import { contentTypeFromParam } from "@app/shared";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminFrame } from "../../../../../components/admin/admin-frame";
import { ContentList } from "../../../../../components/admin/content/content-list";
import { RetryButton } from "../../../../../components/auth/retry-button";
import { Notice } from "../../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../../lib/api/account";
import { CONTENT_PAGE_SIZE, EDITABLE_TYPES, type ContentItem } from "../../../../../lib/content";
import { messages } from "../../../../../lib/i18n/messages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: messages.content.types["PAGE"]!.many };

const m = messages.content;

// FR-CNT-12: the list for one content type. The session and the permission are checked by the API.
export default async function ContentListPage({ params }: { params: Promise<{ type: string }> }) {
  const { type: param } = await params;
  const type = contentTypeFromParam(param);
  if (!type || !EDITABLE_TYPES.includes(type)) notFound();
  // Profile entries of different kinds are managed together on the Profile screen.
  if (type === "PROFILE_ENTRY") redirect("/admin/profile");
  const labels = m.types[type]!;

  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame account={null} title={labels.many} wide>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const list = await adminGet<{ items: ContentItem[] }>(
    `/content?type=${type}&sort=updated&limit=${CONTENT_PAGE_SIZE}`,
  );
  if (list.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={labels.many} wide>
      {list.status === "ok" ? (
        <ContentList
          type={type}
          initialItems={list.data.items.filter((i) => i.state !== "TRASH")}
        />
      ) : list.status === "forbidden" ? (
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
