import { Resend, type CreateEmailOptions, type CreateEmailResponse } from "resend";

const DEFAULT_MIN_INTERVAL_MS = 200; // ~5 requests/sec (safely below Resend's 10 req/sec limit)
const MIN_ALLOWED_INTERVAL_MS = 100;
const MAX_ALLOWED_INTERVAL_MS = 5000;

const DEFAULT_MAX_RATE_LIMIT_RETRIES = 3;
const MAX_ALLOWED_RETRIES = 5;
const MAX_RETRY_DELAY_MS = 15000;

interface ResendRateLimiterState {
  queue: Promise<unknown>;
  nextAllowedAt: number;
  inQueueCount: number;
  client: Resend | null;
  clientApiKey: string | null;
}

declare global {
  var __resendRateLimiterState: ResendRateLimiterState | undefined;
}

function getState(): ResendRateLimiterState {
  if (!globalThis.__resendRateLimiterState) {
    globalThis.__resendRateLimiterState = {
      queue: Promise.resolve(),
      nextAllowedAt: 0,
      inQueueCount: 0,
      client: null,
      clientApiKey: null,
    };
  }
  return globalThis.__resendRateLimiterState;
}

function getMinIntervalMs(): number {
  const raw = process.env.RESEND_MIN_INTERVAL_MS?.trim();
  if (!raw) return DEFAULT_MIN_INTERVAL_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_MIN_INTERVAL_MS;
  return Math.min(
    MAX_ALLOWED_INTERVAL_MS,
    Math.max(MIN_ALLOWED_INTERVAL_MS, Math.round(parsed))
  );
}

function getMaxRateLimitRetries(): number {
  const raw = process.env.RESEND_MAX_RETRIES?.trim();
  if (!raw) return DEFAULT_MAX_RATE_LIMIT_RETRIES;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_MAX_RATE_LIMIT_RETRIES;
  return Math.min(MAX_ALLOWED_RETRIES, Math.max(0, Math.round(parsed)));
}

function getResendClient(apiKey: string): Resend {
  const state = getState();
  if (state.client && state.clientApiKey === apiKey) {
    return state.client;
  }
  state.client = new Resend(apiKey);
  state.clientApiKey = apiKey;
  return state.client;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizeResendError(raw: string, apiKey?: string | null): string {
  let safe = raw;
  const activeKey = apiKey ?? process.env.RESEND_API_KEY?.trim();
  if (activeKey && safe.includes(activeKey)) {
    safe = safe.replaceAll(activeKey, "[REDACTED]");
  }
  safe = safe.replace(/re_[A-Za-z0-9_]{8,}/g, "[REDACTED_KEY]");
  return safe.slice(0, 500);
}

function getHeaderCaseInsensitive(
  headers: Record<string, string> | null | undefined,
  headerName: string
): string | null {
  if (!headers) return null;
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target && typeof value === "string") {
      return value.trim();
    }
  }
  return null;
}

function parseRetryAfterMs(
  headers: Record<string, string> | null | undefined,
  minIntervalMs: number
): number | null {
  const raw = getHeaderCaseInsensitive(headers, "retry-after");
  if (!raw) return null;

  // Numeric seconds format (e.g. "2" or "0.5")
  const asSeconds = Number(raw);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(
      MAX_RETRY_DELAY_MS,
      Math.max(minIntervalMs, Math.ceil(asSeconds * 1000))
    );
  }

  // HTTP-date format (e.g. "Wed, 21 Oct 2015 07:28:00 GMT")
  const asDateMs = Date.parse(raw);
  if (Number.isFinite(asDateMs)) {
    const diff = asDateMs - Date.now();
    if (diff > 0) {
      return Math.min(MAX_RETRY_DELAY_MS, Math.max(minIntervalMs, diff));
    }
  }

  return null;
}

function isRateLimitError(
  error: CreateEmailResponse["error"]
): boolean {
  if (!error) return false;
  if (error.name === "rate_limit_exceeded") return true;
  if (error.statusCode === 429) return true;
  if (/rate_limit_exceeded|too many requests|\b429\b/i.test(error.message || "")) {
    return true;
  }
  return false;
}

export interface RateLimitedSendResult {
  response: CreateEmailResponse;
  rateLimitRetries: number;
  rateLimitHit: boolean;
}

/**
 * Shared process-wide FIFO rate-limited sender for ALL outgoing Resend emails
 * (both provider notifications and admin summary emails share this exact queue).
 *
 * - Serializes calls sequentially with configurable spacing (default 200ms ≈ 5 req/sec).
 * - On HTTP 429 / rate_limit_exceeded, pauses the shared queue using Retry-After
 *   (when provided) or bounded exponential backoff with jitter, then retries.
 * - Never exposes API keys or recipient email addresses in logs.
 */
export function sendEmailWithRateLimit(
  apiKey: string,
  options: CreateEmailOptions,
  contextLabel: string
): Promise<RateLimitedSendResult> {
  const state = getState();
  state.inQueueCount += 1;

  const task = async (): Promise<RateLimitedSendResult> => {
    const resend = getResendClient(apiKey);
    const minIntervalMs = getMinIntervalMs();
    const maxRetries = getMaxRateLimitRetries();

    let attempt = 0;
    let rateLimitHit = false;

    try {
      while (true) {
        // Respect shared global pacing slot across provider + admin queues
        const waitMs = Math.max(0, state.nextAllowedAt - Date.now());
        if (waitMs > 0) {
          await sleep(waitMs);
        }

        // Reserve the next slot BEFORE invoking Resend so pacing stays strict
        state.nextAllowedAt = Math.max(Date.now(), state.nextAllowedAt) + minIntervalMs;

        const response = await resend.emails.send(options);

        if (!response.error) {
          return {
            response,
            rateLimitRetries: attempt,
            rateLimitHit,
          };
        }

        if (!isRateLimitError(response.error)) {
          // Non-rate-limit error (e.g. 401/403/422) -> do not retry blindly
          return {
            response,
            rateLimitRetries: attempt,
            rateLimitHit,
          };
        }

        rateLimitHit = true;

        if (attempt >= maxRetries) {
          console.warn(
            `[ResendRateLimiter] Rate limit exhausted retries (${attempt}/${maxRetries}) for ${contextLabel}: ${sanitizeResendError(response.error.message || "rate_limit_exceeded", apiKey)}`
          );
          return {
            response,
            rateLimitRetries: attempt,
            rateLimitHit,
          };
        }

        attempt += 1;

        const retryAfterMs = parseRetryAfterMs(response.headers, minIntervalMs);
        const backoffMs =
          retryAfterMs ??
          Math.min(1000 * Math.pow(2, attempt - 1), 8000) +
            Math.floor(Math.random() * 150);

        // Push back the SHARED queue so other queued provider & admin emails wait too
        state.nextAllowedAt = Math.max(state.nextAllowedAt, Date.now() + backoffMs);

        console.warn(
          `[ResendRateLimiter] HTTP 429 / rate_limit_exceeded for ${contextLabel}. ` +
            `Retry ${attempt}/${maxRetries} after ${backoffMs}ms ` +
            `(source=${retryAfterMs !== null ? "Retry-After" : "exponential-backoff"}, pendingQueue=${state.inQueueCount}).`
        );
      }
    } finally {
      state.inQueueCount = Math.max(0, state.inQueueCount - 1);
    }
  };

  // Chain onto the shared promise queue; isolate errors so subsequent items always run
  const resultPromise = state.queue.then(task, task);
  state.queue = resultPromise.then(
    () => undefined,
    () => undefined
  );

  return resultPromise;
}
