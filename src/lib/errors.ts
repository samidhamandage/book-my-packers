import mongoose from "mongoose";

export class AppError extends Error {
  statusCode: number;
  code?: string;

  constructor(message: string, statusCode = 500, code?: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const mongoErr = err as { code?: number; cause?: { code?: number } };
  return mongoErr.code === 11000 || mongoErr.cause?.code === 11000;
}

export function isTransientTransactionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    code?: number;
    errorLabels?: string[];
    hasErrorLabel?: (label: string) => boolean;
    message?: string;
  };
  if (typeof e.hasErrorLabel === "function") {
    if (
      e.hasErrorLabel("TransientTransactionError") ||
      e.hasErrorLabel("UnknownTransactionCommitResult")
    ) {
      return true;
    }
  }
  if (Array.isArray(e.errorLabels)) {
    if (
      e.errorLabels.includes("TransientTransactionError") ||
      e.errorLabels.includes("UnknownTransactionCommitResult")
    ) {
      return true;
    }
  }
  // WriteConflict = 112, LockTimeout = 24, NoSuchTransaction = 251
  if (e.code === 112 || e.code === 24 || e.code === 251) {
    return true;
  }
  if (e.message && /WriteConflict|TransientTransactionError/i.test(e.message)) {
    return true;
  }
  return false;
}

export async function runInTransaction<T>(
  work: (session: mongoose.ClientSession) => Promise<T>,
  maxRetries = 18
): Promise<T> {
  let attempt = 0;

  while (true) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction({
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
      });

      const result = await work(session);
      await session.commitTransaction();
      return result;
    } catch (err) {
      if (session.inTransaction()) {
        try {
          await session.abortTransaction();
        } catch {
          // Ignore abort cleanup error
        }
      }

      if (isTransientTransactionError(err) && attempt < maxRetries) {
        attempt += 1;
        const baseDelay = Math.min(25 * Math.pow(1.4, attempt), 400);
        const jitter = Math.floor(Math.random() * 50);
        await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
        continue;
      }

      const msg = err instanceof Error ? err.message : String(err);
      if (/Transaction numbers are only allowed on a replica set/i.test(msg)) {
        throw new AppError(
          "MongoDB transactions require a replica set (such as MongoDB Atlas). Please connect to MongoDB Atlas.",
          503,
          "REPLICA_SET_REQUIRED"
        );
      }

      throw err;
    } finally {
      await session.endSession();
    }
  }
}

export function getErrorMessage(err: unknown, fallback = "Unexpected server error."): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
