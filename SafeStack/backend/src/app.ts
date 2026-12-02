import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import config from './config/environment';
import { errorHandler } from './middleware/errorHandler';
import loggingMiddleware from './middleware/logging';
import rateLimiter from './middleware/rateLimiter';
import routes, { healthCheckHandler } from './routes';

const app: Application = express();

// Trust reverse proxy (Nginx / Cloudflare) for accurate client IP in rate limiting & logging
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, curl, Postman)
      if (!origin) return callback(null, true);
      // Allow the configured frontend URL
      if (origin === config.frontendUrl) return callback(null, true);
      // Allow localhost in development
      if (
        config.nodeEnv === 'development' &&
        (origin.includes('localhost') || origin.includes('127.0.0.1'))
      ) {
        return callback(null, true);
      }
      // Reject all other origins
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);

// Body parsing middleware — limits apply to JSON/URL-encoded API calls only.
// File uploads are handled by multer with separate configurable limits.
app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging middleware
app.use(loggingMiddleware);

// Public Health Check Endpoints (Publicly accessible without JWT, bypasses rate limiting)
app.get('/health', healthCheckHandler);
app.get('/api/v1/health', healthCheckHandler);

// Rate limiting
app.use('/api/', rateLimiter);

// API routes
app.use('/api/v1', routes);

// Root endpoint
app.get('/', (req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'SafeStack Backend API',
    version: '1.0.0',
    documentation: '/api/v1',
  });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found',
    },
  });
});

// Error handling middleware (must be last)
app.use(errorHandler);

export default app;
