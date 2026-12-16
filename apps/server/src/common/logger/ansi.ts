import { useColor } from './logger.options';

type Paint = (text: string) => string;

const paint =
  (open: number, close: number): Paint =>
  (text) =>
    useColor ? `\x1b[${open}m${text}\x1b[${close}m` : text;

export const ansi = {
  dim: paint(2, 22),
  bold: paint(1, 22),
  red: paint(31, 39),
  green: paint(32, 39),
  yellow: paint(33, 39),
  blue: paint(34, 39),
  magenta: paint(35, 39),
  cyan: paint(36, 39),
  gray: paint(90, 39),
  redBright: paint(91, 39),
  greenBright: paint(92, 39),
  yellowBright: paint(93, 39),
  blueBright: paint(94, 39),
  magentaBright: paint(95, 39),
  cyanBright: paint(96, 39),
};

const contextPalette: Paint[] = [
  ansi.cyan,
  ansi.magenta,
  ansi.blue,
  ansi.green,
  ansi.yellow,
  ansi.cyanBright,
  ansi.magentaBright,
  ansi.blueBright,
  ansi.greenBright,
];

/** The same context name always gets the same colour, so a source is easy to follow. */
export const colorForContext = (context: string): Paint => {
  let hash = 0;
  for (const char of context) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return contextPalette[hash % contextPalette.length];
};

export const colorForStatus = (status: number): Paint => {
  if (status >= 500) return ansi.red;
  if (status >= 400) return ansi.yellow;
  if (status >= 300) return ansi.cyan;
  return ansi.green;
};

export const colorForDuration = (ms: number, slowMs: number): Paint => {
  if (ms >= slowMs * 5) return ansi.red;
  if (ms >= slowMs) return ansi.yellow;
  return ansi.dim;
};
