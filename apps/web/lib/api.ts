import type { ApiResponse, ErrorCode, ImageRef } from '@bigday/shared-types';

export class ApiError extends Error {
  constructor(readonly code: ErrorCode | 'OFFLINE', message: string, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

/** Goes up with every change that was saved, so that lists kept in memory know when they are old. */
export let changes = 0;

/** Tells the admin site that the session has ended, whichever request found out. */
export const SIGNED_OUT = 'bigday:signed-out';

export async function api<T>(path: string, options: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  let reply: ApiResponse<T>;
  try {
    const response = await fetch(process.env.NEXT_PUBLIC_API_URL + path, {
      method, credentials: 'include', signal: signal ?? null,
      ...(body !== undefined && (body instanceof Blob
        ? { body, headers: { 'Content-Type': body.type } }
        : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })),
    });
    reply = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('OFFLINE', 'Could not reach ARS Big Day. Check the internet connection and try again.');
  }
  if (!reply.success && reply.error.code === 'UNAUTHENTICATED' && path.startsWith('/admin/')) window.dispatchEvent(new Event(SIGNED_OUT));
  if (!reply.success) throw new ApiError(reply.error.code, reply.error.message, reply.error.fields);
  if (method !== 'GET') changes++;
  return reply.data;
}

export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : 'Something went wrong. Please try again.');

export const imageUrl = (image: ImageRef) => process.env.NEXT_PUBLIC_API_URL + image.path;
