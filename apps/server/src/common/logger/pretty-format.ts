import { format } from 'date-fns';
import { ansi, colorForContext } from './ansi';

/**
 * Renders one pino record as one console line:
 *
 *   14:02:11.123  INFO [AuthResolver] Login successful  code=E1
 *
 * followed, for errors, by an indented stack trace. Kept free of pino-pretty specifics so it can be
 * unit-tested on plain objects.
 */

const MAX_VALUE_LENGTH = 500;
const STACK_INDENT = '      ';

const LEVELS: Record<number, { label: string; paint: (s: string) => string }> = {
  10: { label: 'TRACE', paint: ansi.gray },
  20: { label: 'DEBUG', paint: ansi.blue },
  30: { label: 'INFO', paint: ansi.green },
  40: { label: 'WARN', paint: ansi.yellow },
  50: { label: 'ERROR', paint: ansi.red },
  60: { label: 'FATAL', paint: (s) => ansi.bold(ansi.redBright(s)) },
};

/** Keys that are either rendered elsewhere on the line or are noise in a dev console. */
const HIDDEN_KEYS = new Set([
  'level',
  'time',
  'msg',
  'context',
  'pid',
  'hostname',
  'env',
  'uid',
  'req',
  'res',
  'responseTime',
  'err',
  'error',
  'stack',
]);

const formatTime = (time: unknown): string =>
  format(
    new Date(typeof time === 'number' || typeof time === 'string' ? time : Date.now()),
    'HH:mm:ss.SSS',
  );

const formatContext = (context: unknown): string => {
  const name = typeof context === 'string' && context ? context : 'App';
  return colorForContext(name)(`[${name}]`);
};

const truncate = (text: string) =>
  text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;

const formatValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return /^[\w.:/@+-]+$/.test(value) ? truncate(value) : truncate(JSON.stringify(value));
  }
  try {
    return truncate(JSON.stringify(value) ?? String(value));
  } catch {
    return '[unserializable]';
  }
};

const formatExtras = (log: Record<string, unknown>): string => {
  const parts = Object.keys(log)
    .filter((key) => !HIDDEN_KEYS.has(key) && log[key] !== undefined)
    .map((key) => `${key}=${formatValue(log[key])}`);
  return parts.length ? `  ${ansi.dim(parts.join(' '))}` : '';
};

interface ErrorLike {
  message?: string;
  stack?: string;
}

const isErrorLike = (value: unknown): value is ErrorLike =>
  typeof value === 'object' && value !== null && ('stack' in value || 'message' in value);

/** The error attached to a record, whichever key the caller used for it. */
const findError = (log: Record<string, unknown>): ErrorLike | undefined => {
  if (isErrorLike(log.err)) return log.err;
  if (isErrorLike(log.error)) return log.error;
  if (typeof log.stack === 'string') {
    return { stack: log.stack, message: typeof log.message === 'string' ? log.message : undefined };
  }
  return undefined;
};

/** Frames from our own code stay bright; framework and Node internals are dimmed. */
const formatStack = (error: ErrorLike, levelPaint: (s: string) => string): string => {
  const lines = (error.stack || error.message || '').split('\n').filter(Boolean);
  if (!lines.length) return '';
  return lines
    .map((line, index) => {
      const trimmed = line.trim();
      if (index === 0 || !trimmed.startsWith('at ')) return STACK_INDENT + levelPaint(trimmed);
      const ours = trimmed.includes('/src/') && !trimmed.includes('node_modules');
      return STACK_INDENT + (ours ? trimmed : ansi.dim(trimmed));
    })
    .map((line) => `\n${line}`)
    .join('');
};

/**
 * Error-like keys that are plain strings (e.g. `error: err.message`) are shown as extras rather
 * than as a stack, so they still reach the console.
 */
const stringErrorExtras = (log: Record<string, unknown>): Record<string, unknown> => {
  const extras: Record<string, unknown> = {};
  if (typeof log.error === 'string') extras.error = log.error;
  return extras;
};

export const formatLogLine = (log: Record<string, unknown>): string => {
  const level = LEVELS[log.level as number] ?? {
    label: String(log.level),
    paint: (s: string) => s,
  };
  const error = findError(log);

  let message = typeof log.msg === 'string' ? log.msg : '';
  if (!message && typeof log.message === 'string') message = log.message;
  if (!message && error?.message) message = error.message;

  const shown = { ...log, ...stringErrorExtras(log) };
  // `message` is how some call sites spell `msg`: don't print it twice.
  if (shown.message === message) shown.message = undefined;
  const extras = formatExtras(shown);

  // Warnings and errors take their level's colour, unless the message brings its own colours.
  const hasOwnColors = message.includes('\x1b[');
  const paintedMessage =
    (log.level as number) >= 40 && !hasOwnColors ? level.paint(message) : message;

  return [
    ansi.dim(formatTime(log.time)),
    level.paint(level.label.padStart(5)),
    formatContext(log.context),
    paintedMessage + extras,
  ]
    .join(' ')
    .concat(error ? formatStack(error, level.paint) : '');
};
