import { NextRequest, NextResponse } from "next/server";
import { getErrorMessage } from "@/lib/errors";
import { isAdminRequestAuthorized } from "@/lib/security";
import { runSeed } from "@/services/seedService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = isAdminRequestAuthorized(request);
  if (!auth.configured) {
    return NextResponse.json(
      { error: "ADMIN_SECRET is not configured on the server." },
      { status: 503 }
    );
  }
  if (!auth.authorized) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const result = await runSeed();
    return NextResponse.json({
      success: true,
      message: "Idempotent database seed executed.",
      result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Seed failed.") },
      { status: 500 }
    );
  }
}
