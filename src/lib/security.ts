import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";

export const ADMIN_COOKIE_NAME = "prowider_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = sha256Buffer(a);
  const bufB = sha256Buffer(b);
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAdminSecret(): string | null {
  const secret = process.env.ADMIN_SECRET?.trim();
  return secret && secret.length > 0 ? secret : null;
}

export function getWebhookSecret(): string | null {
  const secret = process.env.WEBHOOK_SECRET?.trim();
  return secret && secret.length > 0 ? secret : null;
}

export function createWebhookSignature(rawBody: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }

  const normalized = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(normalized)) {
    return false;
  }

  const expectedHex = createWebhookSignature(rawBody, secret);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const providedBuf = Buffer.from(normalized, "hex");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function signAdminSessionToken(secret: string): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = `${expiresAt}.${nonce}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`admin-session:${payload}`, "utf8")
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined, secret: string): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [expiresAtStr, nonce, providedSig] = parts;
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now() || !nonce) {
    return false;
  }

  if (!/^[0-9a-fA-F]{64}$/.test(providedSig)) {
    return false;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`admin-session:${expiresAtStr}.${nonce}`, "utf8")
    .digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(expectedSig, "hex"),
    Buffer.from(providedSig, "hex")
  );
}

export function verifyAdminSecret(candidate: string | null | undefined): boolean {
  const adminSecret = getAdminSecret();
  if (!adminSecret || !candidate) return false;
  return safeEqualStrings(candidate.trim(), adminSecret);
}

export function isAdminRequestAuthorized(request: NextRequest): {
  authorized: boolean;
  configured: boolean;
} {
  const adminSecret = getAdminSecret();
  if (!adminSecret) {
    return { authorized: false, configured: false };
  }

  const headerSecret = request.headers.get("x-admin-secret");
  if (headerSecret && safeEqualStrings(headerSecret.trim(), adminSecret)) {
    return { authorized: true, configured: true };
  }

  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (verifyAdminSessionToken(token, adminSecret)) {
    return { authorized: true, configured: true };
  }

  return { authorized: false, configured: true };
}

export async function isServerAdminAuthenticated(): Promise<{
  authenticated: boolean;
  configured: boolean;
}> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) {
    return { authenticated: false, configured: false };
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return {
    authenticated: verifyAdminSessionToken(token, adminSecret),
    configured: true,
  };
}
