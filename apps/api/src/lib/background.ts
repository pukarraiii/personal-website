/**
 * Runs work in the background and keeps track of it, so a request never waits for it, a failure is
 * logged and never crashes anything, and tests and shutdown can wait with `settle()`.
 */
export class BackgroundJobs {
  private readonly pending = new Set<Promise<void>>();

  run(label: string, work: () => Promise<unknown>): void {
    const job: Promise<void> = work()
      .then(() => undefined)
      .catch((err: unknown) => {
        console.error(`${label} failed:`, err instanceof Error ? err.message : err);
      })
      .finally(() => this.pending.delete(job));
    this.pending.add(job);
  }

  async settle(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }
}

/** At most `limit` jobs at once; the rest wait their turn. */
export class Semaphore {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly limit: number) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active += 1;
    try {
      return await work();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }
}
