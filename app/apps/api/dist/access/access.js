import { createParamDecorator, SetMetadata } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
export const RULE = 'access-rule';
/** Every route needs one of these. A route without one refuses everybody. */
export const Public = () => SetMetadata(RULE, { who: 'anyone' });
export const CustomerOnly = () => SetMetadata(RULE, { who: 'customer' });
export const AnyAdmin = () => SetMetadata(RULE, { who: 'admin' });
/** Holding any one of these is enough. */
export const RequirePermission = (...anyOf) => SetMetadata(RULE, { who: 'admin', anyOf });
export const Admin = createParamDecorator((_, context) => context.switchToHttp().getRequest().admin);
export const Customer = createParamDecorator((_, context) => context.switchToHttp().getRequest().customer);
/**
 * Limits a query to the admin's own dealers: where: { dealerId: dealerFilter(admin) }
 * Holders of the `everywhere` permission are not limited. Pass it only for set-up data, never for stock, customers or collection:
 * a person can be both a Branding Admin and a coordinator.
 */
export function dealerFilter(admin, everywhere) {
    return admin.dealers === 'ALL' || (everywhere && admin.permissions.has(everywhere)) ? undefined : { in: admin.dealers.map(d => d.id) };
}
/** Use before acting on a dealer named in a request. Says "not found" so other dealers are not revealed. */
export function requireDealer(admin, dealerId, everywhere) {
    if (dealerFilter(admin, everywhere)?.in.includes(dealerId) === false)
        throw new AppError('NOT_FOUND', 404, 'Not found.');
}
//# sourceMappingURL=access.js.map