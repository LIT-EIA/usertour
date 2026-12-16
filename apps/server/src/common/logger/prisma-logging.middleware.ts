import { Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ansi, colorForDuration } from './ansi';

const SLOW_QUERY_MS = Number(process.env.PRISMA_SLOW_QUERY_MS) || 100;

/**
 * One line per Prisma query, e.g. `User.findMany 12ms`. Queries slower than PRISMA_SLOW_QUERY_MS
 */
export const prismaLoggingMiddleware = (): Prisma.Middleware => {
  const logger = new Logger('Prisma');
  return async (params, next) => {
    const started = performance.now();
    try {
      return await next(params);
    } finally {
      const ms = Math.round(performance.now() - started);
      const query = `${params.model ?? 'raw'}.${params.action}`;
      const message = `${ansi.bold(query)} ${colorForDuration(ms, SLOW_QUERY_MS)(`${ms}ms`)}`;
      if (ms >= SLOW_QUERY_MS) {
        logger.warn(`${message} (slow)`);
      } else {
        logger.log(message);
      }
    }
  };
};
