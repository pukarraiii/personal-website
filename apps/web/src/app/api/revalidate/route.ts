import { revalidateTag } from "next/cache";
import { isAuthorized, MAX_BODY_CHARS, parseTags } from "../../../lib/revalidate";

// The API calls this after content or settings are published so pages update within 60 seconds
// (NFR-PER-07). It does one thing: mark the named cache tags stale. `{ expire: 0 }` means the next
// visitor gets fresh content, never the old copy, which matters for unpublishing.
const fail = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

export async function POST(request: Request) {
  if (!isAuthorized(request.headers.get("authorization"), process.env["REVALIDATE_SECRET"])) {
    return fail(401, "unauthorized", "Not allowed.");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return fail(413, "too_large", "Request too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, "invalid_request", "Send JSON.");
  }
  const tags = parseTags(body);
  if (!tags) return fail(400, "invalid_request", "Send { tags: [...] } with known tags.");
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: tags });
}
