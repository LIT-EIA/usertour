/**
 * Logging settings read from the environment:
 *
 * - LOG_FORMAT        `pretty` (one coloured line per message) or `json` (one JSON object per line).
 *                     Defaults to `json` in production and `pretty` everywhere else.
 * - LOG_LEVEL         pino level: trace, debug, info, warn, error, fatal. Defaults to `debug`.
 * - NO_COLOR / FORCE_COLOR  turn colours off or on whatever the terminal says.
 */
export const LOG_FORMAT: 'pretty' | 'json' =
  process.env.LOG_FORMAT === 'json' || process.env.LOG_FORMAT === 'pretty'
    ? process.env.LOG_FORMAT
    : process.env.NODE_ENV === 'production'
      ? 'json'
      : 'pretty';

export const isPrettyLogs = LOG_FORMAT === 'pretty';

export const LOG_LEVEL = process.env.LOG_LEVEL || 'debug';

// Like Nest's own console logger, pretty output is coloured even when stdout is not detected as a
// TTY (watch mode, pnpm, IDE terminals): pretty is dev-only, and NO_COLOR turns colours off.
// Tests get plain text so they can compare lines.
const colorSupported =
  process.env.NO_COLOR || process.env.NODE_ENV === 'test'
    ? false
    : process.env.FORCE_COLOR
      ? process.env.FORCE_COLOR !== '0'
      : true;

/** Colours are only ever written into pretty output, never into JSON logs. */
export const useColor = isPrettyLogs && colorSupported;
