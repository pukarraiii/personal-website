// IR-07, IR-09: file storage behind our own interface, so the provider can be replaced without
// losing the Owner's files, and its credentials never leave the server.
export interface StoredFile {
  /** Where it is kept (used to delete it). */
  key: string;
  /** The public address visitors' browsers load it from. */
  url: string;
}

export interface BlobStore {
  put(key: string, body: Buffer, options: { contentType: string }): Promise<StoredFile>;
  delete(keys: string[]): Promise<void>;
}

/** Test double: keeps files in memory and can be told to fail. */
export class MemoryBlobStore implements BlobStore {
  readonly files = new Map<string, { body: Buffer; contentType: string }>();
  failPuts = false;
  failDeletes = false;
  /** Fail every put after this many have succeeded (null: never). */
  failPutsAfter: number | null = null;
  private putCount = 0;

  async put(key: string, body: Buffer, options: { contentType: string }): Promise<StoredFile> {
    this.putCount += 1;
    if (this.failPuts || (this.failPutsAfter !== null && this.putCount > this.failPutsAfter)) {
      throw new Error("storage is down (test)");
    }
    this.files.set(key, { body, contentType: options.contentType });
    return { key, url: `https://files.test/${key}` };
  }

  async delete(keys: string[]): Promise<void> {
    if (this.failDeletes) throw new Error("storage is down (test)");
    for (const key of keys) this.files.delete(key);
  }
}
