import type { Revalidator } from "./revalidator.js";

/** Waits before each retry: three retries after the first try (about 1 s, 5 s, 30 s). */
export const DEFAULT_RETRY_DELAYS_MS = [1_000, 5_000, 30_000];

/**
 * Sends refreshes in the background so a publish never waits for, or fails because of, the web app
 * (apps/api/CLAUDE.md: "a failed refresh must not roll back the publish; retry and log").
 * Jobs are tracked so tests and shutdown can wait for them with `settle()`.
 */
export class RefreshDispatcher {
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly revalidator: Revalidator,
    private readonly delaysMs: number[] = DEFAULT_RETRY_DELAYS_MS,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  dispatch = (tags: string[]): void => {
    const job: Promise<void> = this.run(tags).finally(() => this.pending.delete(job));
    this.pending.add(job);
  };

  private async run(tags: string[]): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.revalidator.refresh(tags);
        return;
      } catch (err) {
        const delay = this.delaysMs[attempt];
        if (delay === undefined) {
          console.error(
            `Refreshing the web app failed after ${attempt + 1} tries (${tags.join(", ")}):`,
            err instanceof Error ? err.message : err,
          );
          return;
        }
        await this.sleep(delay);
      }
    }
  }

  async settle(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }
}
