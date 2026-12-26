var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@bigday/database';
import { map } from 'rxjs';
import { AppError } from './app-error.js';
const requestLog = new Logger('Request');
const requestId = (res) => String(res.locals.requestId);
/** Gives each request an ID and logs it without the query string, body or address. */
export function requestContext(req, res, next) {
    const started = performance.now();
    const path = req.path;
    res.locals.requestId = randomUUID();
    res.setHeader('X-Request-Id', requestId(res));
    res.on('finish', () => requestLog.log({ requestId: requestId(res), method: req.method, path, status: res.statusCode, ms: Math.round(performance.now() - started) }));
    next();
}
let EnvelopeInterceptor = class EnvelopeInterceptor {
    intercept(context, next) {
        const res = context.switchToHttp().getResponse();
        return next.handle().pipe(map(data => ({ success: true, data, requestId: requestId(res) })));
    }
};
EnvelopeInterceptor = __decorate([
    Injectable()
], EnvelopeInterceptor);
export { EnvelopeInterceptor };
const BY_STATUS = {
    401: ['UNAUTHENTICATED', 'Please sign in.'],
    403: ['FORBIDDEN', 'You do not have access to this.'],
    404: ['NOT_FOUND', 'Not found.'],
    409: ['CONFLICT', 'This conflicts with an existing record.'],
    413: ['PAYLOAD_TOO_LARGE', 'The request is too large.'],
    429: ['RATE_LIMITED', 'Too many requests. Please wait and try again.'],
};
const fromStatus = (status) => {
    const [code, message] = BY_STATUS[status] ?? ['BAD_REQUEST', 'The request could not be understood.'];
    return new AppError(code, status, message);
};
/** The database is unreachable, or so busy that no connection came free in time. Nothing was changed, so trying again is safe. */
function isBusy(error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError))
        return false;
    const cause = error.meta?.driverAdapterError?.cause;
    return cause?.originalCode === '45028' || (error.code === 'P2028' && error.message.includes('Unable to start a transaction'));
}
function toAppError(error) {
    if (error instanceof AppError)
        return error;
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
            return fromStatus(409);
        if (error.code === 'P2025')
            return fromStatus(404);
        return null;
    }
    const status = error instanceof HttpException ? error.getStatus() : error?.status;
    return typeof status === 'number' && status >= 400 && status < 500 ? fromStatus(status) : null;
}
let ErrorFilter = class ErrorFilter {
    logger = new Logger('Error');
    catch(error, host) {
        const res = host.switchToHttp().getResponse();
        let known = toAppError(error);
        if (!known && isBusy(error)) {
            this.logger.error({ requestId: requestId(res), event: 'database-busy' });
            known = new AppError('SERVICE_UNAVAILABLE', 503, 'ARS Big Day is very busy at the moment. Please try again in a few seconds.', undefined, 5);
        }
        if (!known) {
            const e = error instanceof Error ? error : new Error('Unknown error');
            // Database error messages can contain customer details, so log only the type, code and stack frames.
            const frames = e.stack?.split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8).map(line => line.trim());
            this.logger.error({ requestId: requestId(res), name: e.name, code: e.code, frames });
            known = new AppError('INTERNAL_ERROR', 500, 'Something went wrong. Please try again.');
        }
        if (res.headersSent) {
            res.end();
            return;
        }
        const body = {
            success: false,
            error: { code: known.code, message: known.message, ...(known.fields && { fields: known.fields }) },
            requestId: requestId(res),
        };
        if (known.retryAfterSeconds)
            res.setHeader('Retry-After', known.retryAfterSeconds);
        res.status(known.status).json(body);
    }
};
ErrorFilter = __decorate([
    Catch()
], ErrorFilter);
export { ErrorFilter };
//# sourceMappingURL=http.js.map