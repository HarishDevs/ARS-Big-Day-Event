import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { PermissionCode, RoleCode } from '@bigday/shared-types';
import type { CustomerSession } from '@bigday/database';
import type { Request } from 'express';
import { AppError } from '../common/app-error.js';

export interface AdminAccess {
  sessionId: string; userId: string; name: string; roles: RoleCode[]; permissions: ReadonlySet<PermissionCode>;
  dealers: 'ALL' | { id: string; code: string; name: string }[];
}
export type RequestWithAccess = Request & { admin?: AdminAccess; customer?: CustomerSession };

export type Rule = { who: 'anyone' } | { who: 'customer' } | { who: 'admin'; anyOf?: PermissionCode[] };
export const RULE = 'access-rule';
/** Every route needs one of these. A route without one refuses everybody. */
export const Public = () => SetMetadata(RULE, { who: 'anyone' } satisfies Rule);
export const CustomerOnly = () => SetMetadata(RULE, { who: 'customer' } satisfies Rule);
export const AnyAdmin = () => SetMetadata(RULE, { who: 'admin' } satisfies Rule);
/** Holding any one of these is enough. */
export const RequirePermission = (...anyOf: [PermissionCode, ...PermissionCode[]]) => SetMetadata(RULE, { who: 'admin', anyOf } satisfies Rule);

export const Admin = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<RequestWithAccess>().admin);
export const Customer = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<RequestWithAccess>().customer);

/**
 * Limits a query to the admin's own dealers: where: { dealerId: dealerFilter(admin) }
 * Holders of the `everywhere` permission are not limited. Pass it only for set-up data, never for stock, customers or collection:
 * a person can be both a Branding Admin and a coordinator.
 */
export function dealerFilter(admin: AdminAccess, everywhere?: PermissionCode): { in: string[] } | undefined {
  return admin.dealers === 'ALL' || (everywhere && admin.permissions.has(everywhere)) ? undefined : { in: admin.dealers.map(d => d.id) };
}
/** Use before acting on a dealer named in a request. Says "not found" so other dealers are not revealed. */
export function requireDealer(admin: AdminAccess, dealerId: string, everywhere?: PermissionCode): void {
  if (dealerFilter(admin, everywhere)?.in.includes(dealerId) === false) throw new AppError('NOT_FOUND', 404, 'Not found.');
}
