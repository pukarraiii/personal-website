import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { MenuManager } from "../../../../components/admin/menus/menu-manager";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../lib/api/account";
import { messages } from "../../../../lib/i18n/messages";
import type { MenuEntryRow } from "../../../../lib/menus";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: messages.content.menus.title };

const m = messages.content.menus;

// FR-PGM-06, 07. The session and the permission are checked by the API on every call.
export default async function MenusPage() {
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
  const result = await adminGet<{ entries: MenuEntryRow[] }>("/menus");
  if (result.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={m.title} wide>
      {result.status === "ok" ? (
        <MenuManager initial={result.data.entries} />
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
