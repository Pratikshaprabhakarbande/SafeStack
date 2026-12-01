import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger';
import config from '../config/environment';

interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
  };
}

class AppError extends Error {
  statusCode: number;
  code: string;
  isOperational: boolean;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Internal server error';

  // ── Multer errors ──────────────────────────────────────────────────
  if (err.code === 'LIMIT_FILE_SIZE') {
    statusCode = 413;
    code = 'FILE_TOO_LARGE';
    message =
      'File size exceeds maximum allowed upload limit. ' +
      'Please upload a smaller ZIP archive or configure MAX_UPLOAD_SIZE_MB.';
  }

  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    statusCode = 400;
    code = 'UNEXPECTED_FILE_FIELD';
    message = 'Unexpected file field in upload. Expected field name: "project".';
  }

  if (err.code === 'LIMIT_FILE_COUNT') {
    statusCode = 400;
    code = 'TOO_MANY_FILES';
    message = 'Too many files uploaded. Only a single ZIP archive is accepted.';
  }

  if (err.code === 'LIMIT_FIELD_KEY') {
    statusCode = 400;
    code = 'FIELD_NAME_TOO_LONG';
    message = 'Form field name exceeds maximum length.';
  }

  if (err.code === 'LIMIT_FIELD_VALUE') {
    statusCode = 400;
    code = 'FIELD_VALUE_TOO_LONG';
    message = 'Form field value exceeds maximum length.';
  }

  // Multer fileFilter rejection (custom error thrown from upload middleware)
  if (err.message === 'Only ZIP files are allowed') {
    statusCode = 400;
    code = 'INVALID_FILE_TYPE';
    message = 'Only ZIP files are allowed. Please upload a .zip archive.';
  }

  // ── Mongoose validation error ──────────────────────────────────────
  if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Validation failed';
  }

  // ── Mongoose duplicate key error ───────────────────────────────────
  if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_ERROR';
    message = 'Resource already exists';
  }

  // ── JWT errors ─────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    message = 'Invalid token';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'TOKEN_EXPIRED';
    message = 'Token expired';
  }

  // ── Express body-parser payload too large ───────────────────────────
  if (err.type === 'entity.too.large') {
    statusCode = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request payload exceeds the configured size limit.';
  }

  // Mask unhandled internal 500 error messages in production to prevent system info leakage
  if (config.nodeEnv === 'production' && statusCode === 500 && !(err instanceof AppError)) {
    message = 'An unexpected internal server error occurred';
  }

  // Log error
  logger.error('Error:', {
    message: err.message,
    statusCode,
    code,
    stack: err.stack,
    url: req.url,
    method: req.method,
  });

  const response: ErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(err.details && { details: err.details }),
    },
  };

  res.status(statusCode).json(response);
};

export { AppError, errorHandler };
