import winston from "winston";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(["error", "warn", "info", "http", "debug"]).default("info"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  ROOM_TTL_HOURS: z.coerce.number().positive().default(12),
  MAX_ROOMS: z.coerce.number().int().positive().default(1000),
  // High enough for a conference where everyone shares the venue's wifi (one address); MAX_ROOMS is
  // what bounds memory, and this stops one address filling it.
  ROOMS_PER_IP_PER_HOUR: z.coerce.number().int().positive().default(120),
  TRUST_PROXY: z.string().default("false"),
  // Where to keep rooms so they survive a restart; unset keeps them in memory only.
  DATA_FILE: z.string().trim().optional(),
});

/** Express's "trust proxy": "true"/"false", a hop count such as "1", or addresses such as "loopback". */
type TrustProxy = boolean | number | string;

function parseTrustProxy(value: string): TrustProxy {
  const v = value.trim();
  if (v === "" || v === "false") return false;
  if (v === "true") return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

export interface Config {
  port: number;
  logLevel: string;
  corsOrigins: string[];
  roomTtlMs: number;
  maxRooms: number;
  roomsPerIpPerHour: number;
  trustProxy: TrustProxy;
  /** Absent: rooms live in memory only. */
  dataFile?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return {
    port: parsed.PORT,
    logLevel: parsed.LOG_LEVEL,
    corsOrigins: parsed.CORS_ORIGINS.split(",")
      .map((o) => o.trim())
      .filter(Boolean),
    roomTtlMs: parsed.ROOM_TTL_HOURS * 60 * 60 * 1000,
    maxRooms: parsed.MAX_ROOMS,
    roomsPerIpPerHour: parsed.ROOMS_PER_IP_PER_HOUR,
    trustProxy: parseTrustProxy(parsed.TRUST_PROXY),
    dataFile: parsed.DATA_FILE || undefined,
  };
}

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL ?? "info",
  silent: process.env.NODE_ENV === "test",
  format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
  transports: [new winston.transports.Console()],
});
