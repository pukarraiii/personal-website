/**
 * A failure with a safe message for the client (apps/api/CLAUDE.md rule 6: one error shape).
 * The error handler turns it into `{ error: { code, message, fieldErrors?, details? } }`.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly options: {
      fieldErrors?: Record<string, string[]>;
      details?: Record<string, unknown>;
    } = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFoundError = (what = "That item was not found.") =>
  new AppError(404, "not_found", what);
