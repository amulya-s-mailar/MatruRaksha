export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
    public readonly details?: unknown,
  ) {
    super(message ?? code);
  }
}

export const badRequest = (code = 'BAD_REQUEST', details?: unknown) => new AppError(400, code, code, details);
export const unauthorized = (code = 'UNAUTHORIZED') => new AppError(401, code);
export const forbidden = (code = 'FORBIDDEN') => new AppError(403, code);
/** Use 404 rather than 403 for records outside the caller's scope so ids cannot be enumerated. */
export const notFound = (code = 'NOT_FOUND') => new AppError(404, code);
export const conflict = (code = 'CONFLICT', details?: unknown) => new AppError(409, code, code, details);
