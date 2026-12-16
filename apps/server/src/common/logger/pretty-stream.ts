import type PinoPretty from 'pino-pretty';
import { formatLogLine } from './pretty-format';

export const createPrettyStream = () => {
  const pretty: typeof PinoPretty = require('pino-pretty');
  return pretty({
    colorize: false,
    hideObject: true,
    ignore: 'time,level',
    messageFormat: (log) => formatLogLine(log as Record<string, unknown>),
    sync: true,
  });
};
