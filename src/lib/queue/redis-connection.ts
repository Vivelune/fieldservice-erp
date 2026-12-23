import "server-only";

import Redis from "ioredis";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL is not configured.");
}

declare global {
  var invoiceRedisConnection: Redis | undefined;
}

export const redisConnection =
  globalThis.invoiceRedisConnection ??
  new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.invoiceRedisConnection = redisConnection;
}