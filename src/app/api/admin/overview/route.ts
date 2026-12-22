import { NextRequest, NextResponse } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getErrorMessage } from "@/lib/errors";
import { isAdminRequestAuthorized } from "@/lib/security";
import { getAdminOverview } from "@/services/dashboardService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = isAdminRequestAuthorized(request);
  if (!auth.configured) {
    return NextResponse.json(
      { error: "ADMIN_SECRET is not configured on the server." },
      { status: 503 }
    );
  }
  if (!auth.authorized) {
    return NextResponse.json({ error: "Unauthorized. Admin login required." }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "MONGODB_URI is not configured. Add it to .env.local." },
      { status: 503 }
    );
  }

  try {
    await connectDB();
    const overview = await getAdminOverview();
    return NextResponse.json(overview);
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to load admin overview.") },
      { status: 500 }
    );
  }
}
