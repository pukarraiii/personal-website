/** Time comes from here so tests can control it (apps/api/CLAUDE.md rule 10, DR-03). */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
