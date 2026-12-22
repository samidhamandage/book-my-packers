import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getErrorMessage } from "@/lib/errors";
import { isAdminRequestAuthorized } from "@/lib/security";
import { retryPendingAllocations } from "@/services/distributionService";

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
    await connectDB();
    const outcome = await retryPendingAllocations();
    return NextResponse.json({
      success: true,
      message: `Retried ${outcome.totalPendingChecked} pending lead(s): ${outcome.newlyAllocated} allocated, ${outcome.stillPending} still pending.`,
      ...outcome,
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to retry pending allocations.") },
      { status: 500 }
    );
  }
}
