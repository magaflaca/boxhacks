import { fail } from '../core/errors.js';

export function createRateLimit({ max, windowMs, message }) {
  const hits = new Map();

  const sweeper = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, times] of hits) {
      if (!times.length || times.at(-1) < cutoff) hits.delete(key);
    }
  }, windowMs);
  sweeper.unref();

  return function consume(key) {
    const cutoff = Date.now() - windowMs;
    const recent = (hits.get(key) || []).filter((time) => time > cutoff);
    if (recent.length >= max) fail(429, 'rate_limited', message);
    const time = Date.now();
    hits.set(key, [...recent, time]);

    return function undo() {
      const times = hits.get(key) || [];
      const index = times.indexOf(time);
      if (index >= 0) times.splice(index, 1);
    };
  };
}

export const clientIp = (req) => req.headers['x-real-ip'] || req.socket.remoteAddress;
