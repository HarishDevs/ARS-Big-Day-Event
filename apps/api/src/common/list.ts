import type { Page } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { pageSchema } from '@bigday/validation';
import { z } from 'zod';
import { AppError } from './app-error.js';

export const listSchema = pageSchema.extend({ search: z.string().trim().max(100).default(''), status: z.enum(['ACTIVE', 'INACTIVE']).optional() });
export type ListQuery = z.output<typeof listSchema>;
/** For a text search: % _ and \\ typed by a person are looked for as they are, not as wildcards. */
export const literal = (text: string) => text.replace(/[\\%_]/g, '\\$&');
/** The name given with this entry. The customer's own record has the latest one, which can be from another campaign and another person with the same phone. */
export const enteredName = (p: { lead: { customerName: string } | null; customer: { name: string } }): string => p.lead?.customerName ?? p.customer.name;
export const nameContains = (text: string): Prisma.ParticipationWhereInput[] => [{ lead: { customerName: { contains: text } } }, { lead: null, customer: { name: { contains: text } } }];
export const slice = (q: { page: number; pageSize: number }) => ({ skip: (q.page - 1) * q.pageSize, take: q.pageSize });
export async function pageOf<T>(q: { page: number; pageSize: number }, rows: Promise<T[]>, total: Promise<number>): Promise<Page<T>> {
  const [items, count] = await Promise.all([rows, total]);
  return { items, total: count, page: q.page, pageSize: q.pageSize };
}

/** Turns "already exists" from the database into a message on the code field. */
export async function uniqueCode<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new AppError('CONFLICT', 409, 'This code is already used.', { code: 'This code is already used.' });
    throw error;
  }
}
/** Refuses image IDs that do not exist, naming the field. */
export async function requireImages(tx: Prisma.TransactionClient, ids: Record<string, string | null | undefined>): Promise<void> {
  const wanted = Object.entries(ids).filter((e): e is [string, string] => !!e[1]);
  if (!wanted.length) return;
  const found = new Set((await tx.fileAsset.findMany({ where: { id: { in: wanted.map(e => e[1]) } }, select: { id: true } })).map(f => f.id));
  const missing = wanted.filter(e => !found.has(e[1]));
  if (missing.length) throw new AppError('VALIDATION_FAILED', 422, 'Please upload the image again.', Object.fromEntries(missing.map(([field]) => [field, 'Please upload the image again.'])));
}
