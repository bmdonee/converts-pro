import Fastify, {type FastifyInstance} from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import {allowedCorsOrigins, env} from '../config/env.js';
import {checkDatabaseHealth} from '../db/index.js';
import {AppError} from './errors.js';
import {registerAuthRoutes} from './routes/authRoutes.js';
import {registerUploadRoutes} from './routes/uploadRoutes.js';
import {registerJobRoutes} from './routes/jobRoutes.js';
import {registerWorkspaceAndAdminRoutes} from './routes/workspaceAndAdminRoutes.js';
import {registerShareRoutes} from '../services/shareService.js';
import {registerWorkflowRoutes} from '../services/workflowService.js';

export async function buildFastifyApp(): Promise<FastifyInstance> {
  const app = Fastify({
    trustProxy: true,
    logger: {
      level: env.NODE_ENV === 'test' ? 'silent' : 'info',
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-guest-token"]',
          'res.headers["set-cookie"]',
          '*.presignedPutUrl',
          '*.downloadUrl',
          '*.password',
          '*.pdfPassword',
          '*.extractedText',
          '*.filename',
          '*.originalName',
        ],
        remove: true,
      },
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (
        !origin ||
        allowedCorsOrigins.includes(origin) ||
        (env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))
      ) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(cookie, {
    secret: env.COOKIE_SECRET,
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  app.setErrorHandler((error, req, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        requestId: req.id,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? {details: error.details} : {}),
        },
      });
    }

    const statusCode = (error as {statusCode?: number}).statusCode ?? 500;
    if (statusCode === 429) {
      return reply.status(429).send({
        requestId: req.id,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please slow down and try again shortly.',
        },
      });
    }

    req.log.error({err: error, requestId: req.id}, 'Unhandled request error');
    return reply.status(500).send({
      requestId: req.id,
      error: {
        code: 'PROCESSING_FAILED',
        message: 'An unexpected server error occurred.',
      },
    });
  });

  app.get('/v1/health', async (req) => {
    const dbOk = await checkDatabaseHealth();
    return {
      requestId: req.id,
      data: {
        status: dbOk ? 'ok' : 'degraded',
        database: dbOk ? 'connected' : 'unreachable',
        timestamp: new Date().toISOString(),
      },
    };
  });

  await registerAuthRoutes(app);
  await registerUploadRoutes(app);
  await registerJobRoutes(app);
  await registerWorkspaceAndAdminRoutes(app);
  await registerShareRoutes(app);
  await registerWorkflowRoutes(app);

  return app;
}