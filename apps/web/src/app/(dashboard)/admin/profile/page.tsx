import type { ProfileSetting } from "@app/shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { ProfileManager } from "../../../../components/admin/profile/profile-manager";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../lib/api/account";
import type { ContentItem } from "../../../../lib/content";
import { messages } from "../../../../lib/i18n/messages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: messages.content.profile.title };

const m = messages.content.profile;

// FR-PFM-01..03. The session and the permission are checked by the API on every call.
export default async function ProfilePage() {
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
  const [list, setting] = await Promise.all([
    adminGet<{ items: ContentItem[] }>("/content?type=PROFILE_ENTRY&sort=order&limit=100"),
    adminGet<{ key: string; value: ProfileSetting }>("/settings/profile"),
  ]);
  if (list.status === "signed_out" || setting.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={m.title} wide>
      {list.status === "ok" && setting.status === "ok" ? (
        <ProfileManager
          initialItems={list.data.items.filter((i) => i.state !== "TRASH")}
          initialHidden={setting.data.value.hidden}
        />
      ) : list.status === "forbidden" || setting.status === "forbidden" ? (
        <Notice tone="error" title={messages.content.forbidden.title} />
      ) : (
        <div className="tp-stack">
          <Notice tone="error" problem={messages.content.loadFailed} />
          <RetryButton />
        </div>
      )}
    </AdminFrame>
  );
}
