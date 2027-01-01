import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminFrame } from "../../../../../components/admin/admin-frame";
import { MediaDetail } from "../../../../../components/admin/media/media-detail";
import { RetryButton } from "../../../../../components/auth/retry-button";
import { Notice } from "../../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../../lib/api/account";
import { messages } from "../../../../../lib/i18n/messages";
import type { MediaItem, MediaUsageRow } from "../../../../../lib/media";

export const metadata: Metadata = { title: messages.media.title };
export const dynamic = "force-dynamic";

const m = messages.media;

// FR-MED-07, 09: one library item.
export default async function MediaItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame account={null} title={m.title} wide>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const result = await adminGet<{ item: MediaItem; usages: MediaUsageRow[] }>(
    `/media/${encodeURIComponent(id)}`,
  );
  if (result.status === "signed_out") redirect("/sign-in");
  if (result.status === "not_found" || result.status === "invalid") notFound();

  return (
    <AdminFrame account={account} title={m.title} wide>
      {result.status === "ok" ? (
        <MediaDetail initialItem={result.data.item} initialUsages={result.data.usages} />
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
