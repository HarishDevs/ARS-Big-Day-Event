import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Injectable, Logger, type ArgumentsHost, type CallHandler, type ExceptionFilter, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { ApiFailure, ApiSuccess, ErrorCode } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import type { NextFunction, Request, Response } from 'express';
import { map, type Observable } from 'rxjs';
import { AppError } from './app-error.js';

const requestLog = new Logger('Request');
const requestId = (res: Response) => String(res.locals.requestId);

/** Gives each request an ID and logs it without the query string, body or address. */
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const started = performance.now();
  const path = req.path;
  res.locals.requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId(res));
  res.on('finish', () => requestLog.log({ requestId: requestId(res), method: req.method, path, status: res.statusCode, ms: Math.round(performance.now() - started) }));
  next();
}

@Injectable()
export class EnvelopeInterceptor<T> implements NestInterceptor<T, ApiSuccess<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccess<T>> {
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(map(data => ({ success: true, data, requestId: requestId(res) })));
  }
}

const BY_STATUS: Record<number, [ErrorCode, string]> = {
  401: ['UNAUTHENTICATED', 'Please sign in.'],
  403: ['FORBIDDEN', 'You do not have access to this.'],
  404: ['NOT_FOUND', 'Not found.'],
  409: ['CONFLICT', 'This conflicts with an existing record.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request is too large.'],
  429: ['RATE_LIMITED', 'Too many requests. Please wait and try again.'],
};
const fromStatus = (status: number) => {
  const [code, message] = BY_STATUS[status] ?? ['BAD_REQUEST', 'The request could not be understood.'];
  return new AppError(code, status, message);
};

/** The database is unreachable, or so busy that no connection came free in time. Nothing was changed, so trying again is safe. */
function isBusy(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const cause = (error.meta?.driverAdapterError as { cause?: { originalCode?: unknown } } | undefined)?.cause;
  return cause?.originalCode === '45028' || (error.code === 'P2028' && error.message.includes('Unable to start a transaction'));
}

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return fromStatus(409);
    if (error.code === 'P2025') return fromStatus(404);
    // Something it belongs to has just been deleted, or is still in use.
    if (error.code === 'P2003') return new AppError('CONFLICT', 409, 'Something this belongs to was just changed or deleted. Please reload the page.');
    return null;
  }
  const status = error instanceof HttpException ? error.getStatus() : (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 ? fromStatus(status) : null;
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let known = toAppError(error);
    if (!known && isBusy(error)) {
      this.logger.error({ requestId: requestId(res), event: 'database-busy' });
      known = new AppError('SERVICE_UNAVAILABLE', 503, 'ARS Big Day is very busy at the moment. Please try again in a few seconds.', undefined, 5);
    }
    if (!known) {
      const e = error instanceof Error ? error : new Error('Unknown error');
      // Database error messages can contain customer details, so log only the type, code and stack frames.
      const frames = e.stack?.split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8).map(line => line.trim());
      this.logger.error({ requestId: requestId(res), name: e.name, code: (e as { code?: unknown }).code, frames });
      known = new AppError('INTERNAL_ERROR', 500, 'Something went wrong. Please try again.');
    }
    if (res.headersSent) { res.end(); return; }
    const body: ApiFailure = {
      success: false,
      error: { code: known.code, message: known.message, ...(known.fields && { fields: known.fields }) },
      requestId: requestId(res),
    };
    if (known.retryAfterSeconds) res.setHeader('Retry-After', known.retryAfterSeconds);
    res.status(known.status).json(body);
  }
}
