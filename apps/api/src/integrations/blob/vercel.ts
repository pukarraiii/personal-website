import { del, put } from "@vercel/blob";
import type { BlobStore, StoredFile } from "./blob-store.js";

/** Production storage (Vercel Blob). The token stays on the server (IR-09). */
export class VercelBlobStore implements BlobStore {
  constructor(private readonly token: string) {}

  async put(key: string, body: Buffer, options: { contentType: string }): Promise<StoredFile> {
    const result = await put(key, body, {
      access: "public",
      token: this.token,
      contentType: options.contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
      // The path includes the item's generation, so a stored file never changes: cache it hard.
      cacheControlMaxAge: 31_536_000,
    });
    return { key: result.pathname, url: result.url };
  }

  async delete(keys: string[]): Promise<void> {
    if (keys.length > 0) await del(keys, { token: this.token });
  }
}
