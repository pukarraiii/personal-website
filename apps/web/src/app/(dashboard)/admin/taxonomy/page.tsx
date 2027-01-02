import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { TaxonomyManager } from "../../../../components/admin/taxonomy/taxonomy-manager";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../lib/api/account";
import { messages } from "../../../../lib/i18n/messages";
import type { TaxonomyRow } from "../../../../lib/taxonomy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: messages.content.taxonomy.title };

const m = messages.content.taxonomy;

// FR-PRM-02, 03, 08. The session and the permission are checked by the API on every call.
export default async function TaxonomyPage() {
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
  const [categories, tags] = await Promise.all([
    adminGet<{ items: TaxonomyRow[] }>("/taxonomy/categories"),
    adminGet<{ items: TaxonomyRow[] }>("/taxonomy/tags"),
  ]);
  if (categories.status === "signed_out" || tags.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={m.title} wide>
      {categories.status === "ok" && tags.status === "ok" ? (
        <TaxonomyManager categories={categories.data.items} tags={tags.data.items} />
      ) : categories.status === "forbidden" ? (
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
