import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import { ansi, colorForDuration, colorForStatus } from './ansi';
import { LOG_LEVEL, isPrettyLogs } from './logger.options';
import { createPrettyStream } from './pretty-stream';

/** Requests not worth a line each in the dev console. */
const QUIET_PATHS = [/^\/socket\.io\//, /^\/favicon\.ico$/];

const SLOW_REQUEST_MS = 500;

type Req = IncomingMessage & {
  originalUrl?: string;
  body?: { operationName?: string };
  user?: { id?: string };
};

const requestPath = (req: Req) => req.originalUrl || req.url || '';

/** For GraphQL, the operation name says far more than the always-identical `/graphql` path. */
const describeRequest = (req: Req) => {
  const operation = req.body?.operationName;
  const path = requestPath(req).split('?')[0];
  return `${req.method} ${path}${operation ? ` ${ansi.bold(operation)}` : ''}`;
};

const describeOutcome = (res: ServerResponse, responseTime: number) =>
  `${colorForStatus(res.statusCode)(String(res.statusCode))} ${colorForDuration(
    responseTime,
    SLOW_REQUEST_MS,
  )(`${responseTime}ms`)}`;

const prettyHttpLogging = {
  autoLogging: {
    ignore: (req: Req) => QUIET_PATHS.some((pattern) => pattern.test(requestPath(req))),
  },
  customLogLevel: (_req: Req, res: ServerResponse, err?: Error) => {
    if (err || res.statusCode >= 500) return 'error' as const;
    if (res.statusCode >= 400) return 'warn' as const;
    return 'info' as const;
  },
  customSuccessMessage: (req: Req, res: ServerResponse, responseTime: number) =>
    `${describeRequest(req)} ${describeOutcome(res, responseTime)}`,
  customErrorMessage: (req: Req, res: ServerResponse) =>
    // pino-http has no response time for this callback; the status is what matters here.
    `${describeRequest(req)} ${colorForStatus(res.statusCode)(String(res.statusCode))}`,
  // Nest's exception handler already logs the real error with its stack: keep this line short.
  customSuccessObject: () => ({ context: 'HTTP' }),
  customErrorObject: () => ({ context: 'HTTP' }),
};

const jsonHttpLogging = {
  autoLogging: false,
  customSuccessObject: (req: Req) => ({
    env: process.env.NODE_ENV,
    uid: req.user?.id || 'anonymous',
  }),
};

export const createLoggerParams = (): Params => {
  const options = {
    redact: {
      paths: ['pid', 'hostname', 'req.headers'],
      remove: true,
    },
    genReqId: () => undefined,
    level: LOG_LEVEL,
    ...(isPrettyLogs ? prettyHttpLogging : jsonHttpLogging),
  };

  return {
    pinoHttp: isPrettyLogs ? [options, createPrettyStream()] : options,
  } as Params;
};
