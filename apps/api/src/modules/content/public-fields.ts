import type { ContentType } from "@app/shared";

/**
 * What a visitor may see of a piece of content (FR-PRJ-09, FR-TST-07, BR-01). The working copy holds
 * private facts (how permission was given, who a client is); this removes them before anything is
 * served, so the public site cannot show them even by mistake.
 */
export function publicFields(type: ContentType, content: unknown): unknown {
  if (!content || typeof content !== "object") return content;
  const fields = { ...(content as Record<string, unknown>) };
  if (type === "PROJECT") {
    // The client's name is shown only with permission recorded; otherwise it is left off entirely.
    if (fields["clientPermission"] !== true) delete fields["clientName"];
    delete fields["clientPermission"];
  }
  if (type === "TESTIMONIAL") {
    delete fields["permissionNote"];
    delete fields["photoPermitted"];
    delete fields["permission"];
    // A photograph is shown only when the permission covers it.
    if ((content as Record<string, unknown>)["photoPermitted"] !== true) delete fields["photo"];
  }
  return fields;
}
