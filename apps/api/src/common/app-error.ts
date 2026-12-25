import type { ErrorCode } from '@bigday/shared-types';

/** An expected failure. Its message is shown to the user. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode, readonly status: number, message: string,
    readonly fields?: Record<string, string>, readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
