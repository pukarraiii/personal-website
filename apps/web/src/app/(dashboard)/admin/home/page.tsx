import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../lib/api/account";
import type { ContentItem } from "../../../../lib/content";
import { messages } from "../../../../lib/i18n/messages";

export const dynamic = "force-dynamic";

// FR-HOM-*, FR-PGM-02..04: the Home page is one locked item. This opens it in the editor.
export default async function HomeEditorRedirect() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  const home = account.status === "ok" ? await adminGet<ContentItem>("/content/home") : null;
  if (home?.status === "signed_out") redirect("/sign-in");
  if (home?.status === "ok") redirect(`/admin/content/page/${home.data.id}`);
  return (
    <AdminFrame
      account={account.status === "ok" ? account : null}
      title={messages.content.home.title}
    >
      <div className="tp-stack">
        <Notice tone="error" problem={messages.content.loadFailed} />
        <RetryButton />
      </div>
    </AdminFrame>
  );
}
