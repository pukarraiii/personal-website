// IR-07: how the API tells the web app that published content changed, behind our own interface.
// The web app's /api/revalidate route marks the named cache tags stale (NFR-PER-07).
export interface Revalidator {
  refresh(tags: string[]): Promise<void>;
}

/** Posts the tags to the web app's protected refresh address (web CLAUDE.md, rule 2). */
export class HttpRevalidator implements Revalidator {
  constructor(
    private readonly url: string,
    private readonly secret: string,
    private readonly timeoutMs = 5000,
    private readonly send: typeof fetch = fetch,
  ) {}

  async refresh(tags: string[]): Promise<void> {
    const res = await this.send(this.url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.secret}` },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    // Never include the response body or the secret in the message (it may be logged).
    if (!res.ok) throw new Error(`The web app refused the refresh (status ${res.status}).`);
  }
}

/** Used when no refresh address is configured (development only): says so instead of pretending. */
export class UnconfiguredRevalidator implements Revalidator {
  private warned = false;
  async refresh(): Promise<void> {
    if (!this.warned) {
      this.warned = true;
      console.warn("REVALIDATE_URL is not set: published changes will not refresh the web app.");
    }
  }
}

/** Test double: keeps what was asked, and can fail on demand. */
export class MemoryRevalidator implements Revalidator {
  readonly calls: string[][] = [];
  constructor(public failTimes = 0) {}
  async refresh(tags: string[]): Promise<void> {
    this.calls.push(tags);
    if (this.failTimes > 0) {
      this.failTimes -= 1;
      throw new Error("refresh failed (test)");
    }
  }
}
