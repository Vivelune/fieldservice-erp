import IORedis from "ioredis";

export function createRedisConnection(): IORedis {
  const redisUrl = process.env.REDIS_URL;

  if (!redisUrl) {
    throw new Error("REDIS_URL environment variable is missing.");
  }

  const url = new URL(redisUrl);

  const connection = new IORedis({
    host: url.hostname,
    port: Number(url.port || 6379),

    username: url.username
      ? decodeURIComponent(url.username)
      : undefined,

    password: url.password
      ? decodeURIComponent(url.password)
      : undefined,

    db: url.pathname.length > 1
      ? Number(url.pathname.slice(1))
      : 0,

    tls: url.protocol === "rediss:"
      ? {}
      : undefined,

    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  });

  connection.on("error", (error) => {
    console.error("PDF worker Redis connection error:", error);
  });

  return connection;
}