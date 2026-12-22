import { getServers, setServers } from "node:dns";
import {
  getServers as getPromiseServers,
  setServers as setPromiseServers,
} from "node:dns/promises";
import mongoose from "mongoose";

const DEFAULT_DATABASE_NAME = "prowider";
const PUBLIC_DNS_FALLBACK = ["8.8.8.8", "1.1.1.1"];

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __mongooseCache: MongooseCache | undefined;
  var __dnsFallbackApplied: boolean | undefined;
}

const cached: MongooseCache = global.__mongooseCache ?? {
  conn: null,
  promise: null,
};

global.__mongooseCache = cached;

/**
 * Workaround for Windows environments where Node.js c-ares DNS defaults to loopback
 * (127.0.0.1 / ::1) with no local DNS listener, causing mongodb+srv:// querySrv ECONNREFUSED.
 */
export function configureSafeDnsForSrv(): void {
  if (global.__dnsFallbackApplied) return;
  try {
    const syncServers = getServers();
    const promiseServers = getPromiseServers();
    const isLoopbackOnly = (servers: string[]) =>
      servers.length === 0 ||
      servers.every((s) => s === "127.0.0.1" || s === "::1" || s.startsWith("127."));

    if (isLoopbackOnly(syncServers)) {
      setServers(PUBLIC_DNS_FALLBACK);
    }
    if (isLoopbackOnly(promiseServers)) {
      setPromiseServers(PUBLIC_DNS_FALLBACK);
    }
    global.__dnsFallbackApplied = true;
  } catch (err) {
    // Do not crash if the runtime restricts changing DNS servers,
    // but log a warning so issues aren't silently hidden.
    console.warn("DNS fallback setup skipped:", err instanceof Error ? err.message : err);
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    throw new Error(
      "MONGODB_URI is not configured. Add your MongoDB Atlas connection string to .env.local or .env."
    );
  }

  if (uri.startsWith("mongodb+srv://")) {
    configureSafeDnsForSrv();
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (mongoose.connection.readyState === 0) {
    cached.promise = null;
    cached.conn = null;
  }

  if (!cached.promise) {
    let hasExplicitDb = false;
    try {
      const parsed = new URL(uri);
      hasExplicitDb = parsed.pathname.replace(/^\/+/, "").length > 0;
    } catch {
      hasExplicitDb = false;
    }

    cached.promise = mongoose
      .connect(uri, {
        ...(hasExplicitDb ? {} : { dbName: DEFAULT_DATABASE_NAME }),
        bufferCommands: false,
        maxPoolSize: 20,
        serverSelectionTimeoutMS: 10000,
      })
      .then((mongooseInstance) => mongooseInstance)
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

export function getCurrentQuotaMonth(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}
