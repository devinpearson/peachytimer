import type { RequestHandler } from "express";

interface RateLimitOptions {
  /** Requests allowed per client in each window. */
  limit: number;
  windowMs: number;
  message: string;
  now?: () => number;
}

interface Window {
  count: number;
  resetAt: number;
}

/**
 * A fixed-window limit per client IP (`req.ip`, so set Express's "trust proxy" when the API
 * sits behind a reverse proxy, or every client shares the proxy's address). Answers 429 with
 * Retry-After once a client has used up its window.
 */
export function rateLimit({ limit, windowMs, message, now = Date.now }: RateLimitOptions): RequestHandler {
  const windows = new Map<string, Window>();
  let nextPrune = 0;

  return (req, res, next) => {
    const time = now();
    if (time >= nextPrune) {
      for (const [ip, w] of windows) if (w.resetAt <= time) windows.delete(ip);
      nextPrune = time + windowMs;
    }

    const ip = req.ip ?? "unknown";
    let window = windows.get(ip);
    if (!window || window.resetAt <= time) {
      window = { count: 0, resetAt: time + windowMs };
      windows.set(ip, window);
    }
    if (window.count >= limit) {
      res.set("Retry-After", String(Math.ceil((window.resetAt - time) / 1000)));
      res.status(429).json({ error: message });
      return;
    }
    window.count++;
    next();
  };
}
