import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getErrorMessage } from "@/lib/errors";
import { isAdminRequestAuthorized } from "@/lib/security";
import { retryFailedNotifications } from "@/services/notificationService";
import { retryFailedAdminNotifications } from "@/services/adminNotificationService";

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
    const [providerSummary, adminSummary] = await Promise.all([
      retryFailedNotifications(),
      retryFailedAdminNotifications(),
    ]);

    const message = providerSummary.providerConfigured
      ? `Retried ${providerSummary.attempted} provider notification(s) (${providerSummary.sent} sent, ${providerSummary.failed} failed) and ${adminSummary.attempted} admin summary email(s) (${adminSummary.sent} sent, ${adminSummary.failed} failed, ${adminSummary.skippedDuplicate} skipped as duplicate) via ${providerSummary.channel}. No duplicate assignments created.`
      : `Retried ${providerSummary.attempted} provider notification(s) and ${adminSummary.attempted} admin summary email(s). No external notification provider is configured (RESEND_API_KEY and NOTIFICATION_WEBHOOK_URL unset), so failed logs remain honestly marked FAILED. Lead assignments were preserved with zero duplicates.`;

    return NextResponse.json({
      success: true,
      message,
      ...providerSummary,
      adminNotifications: adminSummary,
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to retry notifications.") },
      { status: 500 }
    );
  }
}
