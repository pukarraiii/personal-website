import type { ContentService } from "../modules/content/index.js";

/** Runs every minute, so an item is live within a minute of its time (FR-CNT-04 allows five). */
export const SCHEDULER_INTERVAL_MS = 60_000;

/**
 * The timed jobs: publish what is due, remove old Trash. Started only by the server process
 * (never by createApp), so tests call `runOnce()` with a fake clock. A tick that arrives while the
 * last one is still running is skipped.
 */
export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<unknown> | null = null;

  constructor(
    private readonly content: ContentService,
    private readonly intervalMs = SCHEDULER_INTERVAL_MS,
  ) {}

  async runOnce(): Promise<{ published: number; purged: number }> {
    const result = { published: 0, purged: 0 };
    // Each job is separate: one failing must not stop the other, and nothing here may crash the server.
    try {
      result.published = await this.content.publishDue();
    } catch (err) {
      console.error("Publishing scheduled items failed:", err);
    }
    try {
      result.purged = await this.content.purgeTrash();
    } catch (err) {
      console.error("Removing old Trash failed:", err);
    }
    return result;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = this.runOnce().finally(() => {
        this.running = null;
      });
    }, this.intervalMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running;
  }
}
