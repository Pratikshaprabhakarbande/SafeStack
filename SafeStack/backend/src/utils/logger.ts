import winston from 'winston';
import config from '../config/environment';

const SENSITIVE_KEYS = new Set([
  'token',
  'secret',
  'password',
  'authorization',
  'apikey',
  'api_key',
  'gemini_api_key',
  'github_token',
  'jwt_secret',
  'jwt_refresh_secret',
  'private_key',
  'privatekey',
]);

const SECRET_PATTERNS = [
  /ghp_[a-zA-Z0-9_]{20,}/g,
  /github_pat_[a-zA-Z0-9_]{20,}/g,
  /ghs_[a-zA-Z0-9_]{20,}/g,
  /bearer\s+[a-zA-Z0-9\-_.]+/gi,
  /(https?:\/\/)[^/:\s]+:[^@\s]+@/gi,
];

export function redactValue(value: any, depth = 0): any {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    let result = value;
    for (const pattern of SECRET_PATTERNS) {
      result = result.replace(pattern, '[REDACTED]');
    }
    return result;
  }
  if (Array.isArray(value)) {
    return value.map((v) => redactValue(v, depth + 1));
  }
  if (typeof value === 'object') {
    const redacted: any = {};
    for (const key of Object.keys(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        redacted[key] = '[REDACTED]';
      } else {
        redacted[key] = redactValue(value[key], depth + 1);
      }
    }
    return redacted;
  }
  return value;
}

const redactSecretsFormat = winston.format((info) => {
  return redactValue(info) as winston.Logform.TransformableInfo;
})();

const logger = winston.createLogger({
  level: config.nodeEnv === 'development' ? 'debug' : 'info',
  format: winston.format.combine(
    redactSecretsFormat,
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.splat(),
    winston.format.json()
  ),
  defaultMeta: { service: 'safestack-backend' },
  transports: [
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

// Console transport: colorized in development, structured JSON in production for Docker logs
if (config.nodeEnv === 'development') {
  logger.add(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    })
  );
} else {
  logger.add(
    new winston.transports.Console({
      format: winston.format.combine(
        redactSecretsFormat,
        winston.format.json()
      ),
    })
  );
}

export default logger;
