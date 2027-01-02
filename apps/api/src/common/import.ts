import type { ImportResult } from '@bigday/shared-types';
import type { z } from 'zod';
import { AppError } from './app-error.js';

/** What is wrong with a line, in one text. Nothing else is caught: if the database fails, the whole request does, and it can be sent again. */
export async function lineResult(exists: boolean, work: () => Promise<Exclude<ImportResult['result'], 'ERROR'>>): Promise<ImportResult> {
  try {
    return { result: await work(), exists, message: null };
  } catch (error) {
    if (!(error instanceof AppError) || error.status >= 500) throw error;
    return { result: 'ERROR', exists, message: [...new Set(Object.values(error.fields ?? {}))].join(' ') || error.message };
  }
}
const LABELS: Record<string, string> = { name: 'Name', code: 'Code', mobile: 'Mobile', email: 'Email', address: 'Address', city: 'City', state: 'State', contactPerson: 'Contact person', status: 'Status', roles: 'Role', dealerIds: 'Dealers' };
export function checked<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const reply = schema.safeParse(input);
  if (reply.success) return reply.data;
  throw new AppError('VALIDATION_FAILED', 422, 'Please check this line.', Object.fromEntries(reply.error.issues.map(i => [i.path.join('.'), `${LABELS[String(i.path[0])] ?? 'Line'}: ${i.message}`])));
}
/** Leaves out empty cells. */
export const given = <T extends Record<string, unknown>>(item: T): Partial<T> => Object.fromEntries(Object.entries(item).filter(([, v]) => (Array.isArray(v) ? v.length : typeof v === 'string' && v.trim()))) as Partial<T>;
/** Compares the fields of after, whatever their order. */
export const same = (before: Record<string, unknown>, after: Record<string, unknown>): boolean => Object.keys(after).every(k => JSON.stringify(before[k] ?? null) === JSON.stringify(after[k] ?? null));
