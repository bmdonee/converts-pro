export type ErrorCode =
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'INVALID_FILE_SIGNATURE'
  | 'QUOTA_EXCEEDED'
  | 'JOB_NOT_FOUND'
  | 'JOB_EXPIRED'
  | 'PROCESSING_FAILED'
  | 'RATE_LIMITED'
  | 'NETWORK_OR_CORS_BLOCKED';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}