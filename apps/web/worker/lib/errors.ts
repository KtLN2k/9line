import { type ApiErrorBody, ERROR_STATUS, type ErrorCode } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import type { Context } from 'hono';
import type { AppEnv } from './types';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message ?? he.errors[code]);
  }
}

export function errorResponse(
  c: Context<AppEnv>,
  code: ErrorCode,
  message?: string,
  fields?: Record<string, string>,
) {
  const body: ApiErrorBody = {
    error: {
      code,
      message: message ?? he.errors[code],
      traceId: c.get('traceId'),
      ...(fields ? { fields } : {}),
    },
  };
  return c.json(body, ERROR_STATUS[code] as 400);
}
