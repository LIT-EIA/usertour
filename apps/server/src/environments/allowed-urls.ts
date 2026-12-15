/** Most origins one environment may list, to keep the per-message check cheap. */
export const MAX_ALLOWED_URLS = 50;

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Origin (`scheme://host[:port]`, lowercase, default port dropped) of an http(s) URL, or null.
 * Paths are ignored: browsers only send the origin, so that is all the SDK check can compare.
 */
export const normalizeAllowedUrl = (input: string | null | undefined): string | null => {
  const value = input?.trim();
  if (!value) {
    return null;
  }
  try {
    const url = new URL(value);
    if (!ALLOWED_PROTOCOLS.has(url.protocol) || !url.hostname) {
      return null;
    }
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
};

/**
 * Normalized, de-duplicated list, or the first entry that is not a valid http(s) URL.
 * Callers reject the whole update on an invalid entry rather than silently dropping it.
 */
export const normalizeAllowedUrls = (
  inputs: readonly string[],
): { allowedUrls: string[]; invalid?: string } => {
  const allowedUrls: string[] = [];
  for (const input of inputs) {
    const origin = normalizeAllowedUrl(input);
    if (!origin) {
      return { allowedUrls: [], invalid: input };
    }
    if (!allowedUrls.includes(origin)) {
      allowedUrls.push(origin);
    }
  }
  return { allowedUrls };
};

/**
 * Whether the SDK may serve an environment to a page at `origin` (the socket's Origin header).
 * An empty list keeps the environment open to any origin; otherwise a missing or unlisted
 * origin is refused.
 */
export const isOriginAllowed = (
  allowedUrls: readonly string[] | null | undefined,
  origin: string | null | undefined,
): boolean => {
  if (!allowedUrls?.length) {
    return true;
  }
  const requestOrigin = normalizeAllowedUrl(origin);
  return !!requestOrigin && allowedUrls.includes(requestOrigin);
};
