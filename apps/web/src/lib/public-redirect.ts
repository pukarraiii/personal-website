import "server-only";
import { notFound, permanentRedirect } from "next/navigation";
import { findRedirect } from "./api/public";

/**
 * For an address nothing is published at: a former address goes to its new home with a permanent
 * redirect (BR-06, DSC-08); anything else is a real 404. If the lookup itself fails the visitor
 * gets the 404 page rather than a broken one.
 */
export async function notFoundOrRedirect(path: string): Promise<never> {
  const target = await findRedirect(path).catch(() => null);
  if (target) permanentRedirect(target);
  notFound();
}
