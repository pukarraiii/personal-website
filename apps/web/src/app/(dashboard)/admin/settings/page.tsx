import type { SettingValues } from "@app/shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { ContactForm } from "../../../../components/admin/settings/contact-form";
import { LocaleForm } from "../../../../components/admin/settings/locale-form";
import { SiteForm } from "../../../../components/admin/settings/site-form";
import { NavigationForm } from "../../../../components/admin/settings/navigation-form";
import { ThemeForm } from "../../../../components/admin/settings/theme-form";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount } from "../../../../lib/api/account";
import { messages } from "../../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.settings.title };
export const dynamic = "force-dynamic";

const m = messages.settings;

// FR-SET-01, 02, 06, 07. The session and the permission are checked by the API on every call.
export default async function SettingsPage() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame account={null} title={m.title}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const result = await adminGet<{ settings: SettingValues }>("/settings");
  if (result.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={m.title}>
      {result.status === "ok" ? (
        <>
          <p className="tp-muted" style={{ marginTop: -16, marginBottom: 8 }}>
            {m.lead}
          </p>
          <SiteForm initial={result.data.settings.site} />
          <ThemeForm initial={result.data.settings.theme} />
          <NavigationForm initial={result.data.settings.navigation} />
          <ContactForm initial={result.data.settings.contact} />
          <LocaleForm initial={result.data.settings.locale} />
        </>
      ) : result.status === "forbidden" ? (
        <Notice tone="error" title={m.forbidden.title} />
      ) : (
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      )}
    </AdminFrame>
  );
}
