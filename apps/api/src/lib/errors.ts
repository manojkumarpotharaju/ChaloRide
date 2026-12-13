export class AppError extends Error {
  constructor(public readonly status: number, public readonly code: string, message?: string, public readonly details?: unknown) {
    super(message ?? code);
  }
}

export const bad = (code: string, message?: string, details?: unknown) => new AppError(400, code, message, details);
export const unauthorized = (message = 'Please sign in again') => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have access to this') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Item') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: string, message?: string) => new AppError(409, code, message);
export const tooMany = (message = 'Too many attempts. Please wait and try again.') => new AppError(429, 'RATE_LIMITED', message);
