import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { MediaLibrary } from "../../../../components/admin/media/media-library";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../lib/api/account";
import { messages } from "../../../../lib/i18n/messages";
import { MEDIA_PAGE_SIZE, type MediaItem, type StorageInfo } from "../../../../lib/media";

export const metadata: Metadata = { title: messages.media.title };
export const dynamic = "force-dynamic";

const m = messages.media;

// FR-MED-01, 09, 10. The session and the permission are checked by the API on every call.
export default async function MediaPage() {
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

  const [list, storage] = await Promise.all([
    adminGet<{ items: MediaItem[] }>(`/media?limit=${MEDIA_PAGE_SIZE}`),
    adminGet<StorageInfo>("/media/storage"),
  ]);
  if (list.status === "signed_out" || storage.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={m.title} wide>
      {list.status === "ok" && storage.status === "ok" ? (
        <MediaLibrary initialItems={list.data.items} initialStorage={storage.data} />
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
