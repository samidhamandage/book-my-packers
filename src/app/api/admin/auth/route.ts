import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  getAdminSecret,
  isAdminRequestAuthorized,
  signAdminSessionToken,
  verifyAdminSecret,
} from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { authorized, configured } = isAdminRequestAuthorized(request);
  return NextResponse.json({
    authenticated: authorized,
    configured,
    webhookConfigured: Boolean(process.env.WEBHOOK_SECRET?.trim()),
    databaseConfigured: Boolean(process.env.MONGODB_URI?.trim()),
  });
}

export async function POST(request: NextRequest) {
  const adminSecret = getAdminSecret();
  if (!adminSecret) {
    return NextResponse.json(
      {
        error:
          "ADMIN_SECRET is not configured on the server. Add ADMIN_SECRET to .env.local and restart.",
      },
      { status: 503 }
    );
  }

  let body: { secret?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.secret || !verifyAdminSecret(body.secret)) {
    return NextResponse.json(
      { error: "Invalid admin secret. Access denied." },
      { status: 401 }
    );
  }

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isHttps =
    forwardedProto === "https" ||
    (!forwardedProto && request.nextUrl.protocol === "https:");

  const token = signAdminSessionToken(adminSecret);
  const response = NextResponse.json({ authenticated: true });

  response.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  return response;
}

export async function DELETE(request: NextRequest) {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isHttps =
    forwardedProto === "https" ||
    (!forwardedProto && request.nextUrl.protocol === "https:");

  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
  return response;
}
