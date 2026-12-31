import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BlobStore, StoredFile } from "./blob-store.js";

/**
 * Files in a folder, for development and the end-to-end tests only (the app refuses to start with
 * this in production). `app.ts` serves the folder at /media-files with `nosniff` and a policy that
 * stops anything in a file from running.
 */
export class LocalBlobStore implements BlobStore {
  constructor(
    readonly directory: string,
    private readonly publicBase: string,
  ) {}

  private resolve(key: string): string {
    const full = path.resolve(this.directory, key);
    // A key never leaves the folder, whatever it contains.
    if (!full.startsWith(path.resolve(this.directory) + path.sep)) throw new Error("bad key");
    return full;
  }

  async put(key: string, body: Buffer): Promise<StoredFile> {
    const file = this.resolve(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    return { key, url: `${this.publicBase}/${key}` };
  }

  async delete(keys: string[]): Promise<void> {
    for (const key of keys) await rm(this.resolve(key), { force: true });
  }
}
