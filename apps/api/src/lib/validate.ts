import type { z } from "zod";
import { AppError } from "./errors.js";

/**
 * Strict validation of every body, query and parameter (apps/api/CLAUDE.md rule 5). A failure
 * names each field and the reason as a code the web app turns into plain words.
 */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  throw new AppError(400, "invalid_request", "Check the details and try again.", { fieldErrors });
}
