import { Types } from "mongoose";
import { sanitizeResendError, sendEmailWithRateLimit } from "@/lib/resendClient";
import { LeadAssignment, NotificationLog } from "@/models";

export type NotificationChannel = "EMAIL" | "WEBHOOK";

export interface NotificationDispatchSummary {
  attempted: number;
  sent: number;
  failed: number;
  providerConfigured: boolean;
  channel: NotificationChannel | "NONE";
  details: Array<{
    leadId: string;
    providerId: string;
    channel: NotificationChannel | "EMAIL";
    recipientEmail: string | null;
    externalMessageId: string | null;
    status: "SENT" | "FAILED";
    errorMessage: string | null;
    retryCount: number;
  }>;
}

interface SingleDispatchPayload {
  leadId: Types.ObjectId | string;
  providerId: Types.ObjectId | string;
  assignmentId?: Types.ObjectId | string | null;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: string;
  description?: string;
  providerName: string;
  providerEmail?: string | null;
}

const DEFAULT_EMAIL_FROM = "Prowider <onboarding@resend.dev>";
const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getResendApiKey(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function getEmailFrom(): string {
  const from = process.env.EMAIL_FROM?.trim();
  return from && from.length > 0 ? from : DEFAULT_EMAIL_FROM;
}

function getEmailTestOverride(): string | null {
  const override = process.env.EMAIL_TEST_TO?.trim();
  return override && override.length > 0 ? override : null;
}

function getNotificationWebhookUrl(): string | null {
  const url = process.env.NOTIFICATION_WEBHOOK_URL?.trim();
  return url && url.length > 0 ? url : null;
}

export function getActiveNotificationChannel(): NotificationChannel | null {
  if (getResendApiKey()) return "EMAIL";
  if (getNotificationWebhookUrl()) return "WEBHOOK";
  return null;
}

function isValidEmail(value: string | null | undefined): value is string {
  if (!value) return false;
  return SIMPLE_EMAIL_REGEX.test(value.trim());
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeErrorText(raw: string): string {
  const apiKey = getResendApiKey();
  let safe = raw;
  if (apiKey && safe.includes(apiKey)) {
    safe = safe.replaceAll(apiKey, "[REDACTED]");
  }
  // Redact any accidental Bearer or Resend key pattern
  safe = safe.replace(/re_[A-Za-z0-9_]{8,}/g, "[REDACTED_KEY]");
  return safe.slice(0, 500);
}

interface DeliveryAttemptResult {
  sent: boolean;
  channel: NotificationChannel;
  recipientEmail: string | null;
  externalMessageId: string | null;
  errorMessage: string | null;
}

function buildLeadEmailContent(payload: SingleDispatchPayload, originalProviderEmail: string | null, isTestRedirect: boolean) {
  const timestamp = new Date().toISOString();
  const desc = payload.description?.trim() || "No additional description provided.";
  const subject = `[Book My Packers] New ${payload.serviceCode} Lead — ${payload.city}`;

  const testBannerHtml = isTestRedirect
    ? `<p style="margin:0 0 16px;padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;color:#92400e;font-size:12px;">
        <strong>Development Test Redirect:</strong> Intended provider email was <code>${escapeHtml(originalProviderEmail || "not set")}</code>. Routed via <code>EMAIL_TEST_TO</code>.
      </p>`
    : "";

  const html = `
    <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 8px;color:#0f172a;font-size:20px;">New Lead Assigned</h2>
        <p style="margin:0 0 20px;color:#475569;font-size:14px;">
          Hello <strong>${escapeHtml(payload.providerName)}</strong>, a new customer enquiry has been assigned to you via <strong>Prowider (Book My Packers)</strong>.
        </p>
        ${testBannerHtml}
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr><td style="padding:8px 0;color:#64748b;width:140px;">Lead ID</td><td style="padding:8px 0;font-family:monospace;color:#0f172a;">${escapeHtml(String(payload.leadId))}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Service</td><td style="padding:8px 0;font-weight:600;color:#1d4ed8;">${escapeHtml(payload.serviceCode)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Customer Name</td><td style="padding:8px 0;font-weight:600;color:#0f172a;">${escapeHtml(payload.customerName)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Mobile Number</td><td style="padding:8px 0;font-family:monospace;color:#0f172a;">${escapeHtml(payload.mobileNumber)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">City</td><td style="padding:8px 0;color:#0f172a;">${escapeHtml(payload.city)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;vertical-align:top;">Requirement</td><td style="padding:8px 0;color:#334155;">${escapeHtml(desc)}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b;">Assigned At</td><td style="padding:8px 0;color:#64748b;font-size:12px;">${escapeHtml(timestamp)}</td></tr>
        </table>
      </div>
      <p style="margin:12px 0 0;color:#94a3b8;font-size:11px;text-align:center;">
        Prowider &bull; Book My Packers Automated Lead Distribution System
      </p>
    </div>
  `.trim();

  const textLines = [
    `New Lead Assigned — Prowider (Book My Packers)`,
    `Provider: ${payload.providerName}`,
    ...(isTestRedirect
      ? [`[TEST REDIRECT] Intended provider email: ${originalProviderEmail || "not set"}`]
      : []),
    `Lead ID: ${String(payload.leadId)}`,
    `Service: ${payload.serviceCode}`,
    `Customer Name: ${payload.customerName}`,
    `Mobile Number: ${payload.mobileNumber}`,
    `City: ${payload.city}`,
    `Requirement: ${desc}`,
    `Assigned At: ${timestamp}`,
  ];

  return { subject, html, text: textLines.join("\n") };
}

async function attemptResendEmailDelivery(
  payload: SingleDispatchPayload,
  apiKey: string
): Promise<DeliveryAttemptResult> {
  const testOverride = getEmailTestOverride();
  const originalEmail = payload.providerEmail?.trim().toLowerCase() || null;

  if (testOverride && !isValidEmail(testOverride)) {
    return {
      sent: false,
      channel: "EMAIL",
      recipientEmail: testOverride,
      externalMessageId: null,
      errorMessage: "EMAIL_TEST_TO is set in environment variables but is not a valid email address.",
    };
  }

  const recipientEmail = testOverride ?? originalEmail;
  if (!isValidEmail(recipientEmail)) {
    return {
      sent: false,
      channel: "EMAIL",
      recipientEmail: recipientEmail ?? null,
      externalMessageId: null,
      errorMessage: `Provider '${payload.providerName}' has a missing or invalid email address.`,
    };
  }

  const emailContent = buildLeadEmailContent(
    payload,
    originalEmail,
    Boolean(testOverride)
  );

  try {
    const contextLabel = `provider:${payload.providerName}:lead:${String(payload.leadId).slice(-6)}`;
    const { response } = await sendEmailWithRateLimit(
      apiKey,
      {
        from: getEmailFrom(),
        to: [recipientEmail],
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
      },
      contextLabel
    );
    const { data, error } = response;

    if (error) {
      const baseMsg = sanitizeResendError(error.message || "Resend API rejected the email.", apiKey);
      const isSandboxRestriction =
        /only send testing emails|verify a domain|testing email address|example\.com/i.test(
          baseMsg
        );
      const hint = isSandboxRestriction
        ? " Hint: In Resend test mode (onboarding@resend.dev), set EMAIL_TEST_TO to your verified Resend account email in .env.local, or verify a custom domain in Resend."
        : "";
      return {
        sent: false,
        channel: "EMAIL",
        recipientEmail,
        externalMessageId: null,
        errorMessage: `Resend error (${error.name ?? "api_error"}): ${baseMsg}${hint}`,
      };
    }

    // Never mark as SENT unless Resend confirms acceptance with a message ID
    if (!data?.id) {
      return {
        sent: false,
        channel: "EMAIL",
        recipientEmail,
        externalMessageId: null,
        errorMessage: "Resend did not return a message ID confirming acceptance.",
      };
    }

    return {
      sent: true,
      channel: "EMAIL",
      recipientEmail,
      externalMessageId: data.id,
      errorMessage: null,
    };
  } catch (err) {
    return {
      sent: false,
      channel: "EMAIL",
      recipientEmail,
      externalMessageId: null,
      errorMessage: sanitizeErrorText(
        err instanceof Error
          ? `Resend delivery exception: ${err.message}`
          : "Unknown Resend delivery exception."
      ),
    };
  }
}

async function attemptWebhookDelivery(
  payload: SingleDispatchPayload,
  webhookUrl: string
): Promise<DeliveryAttemptResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "lead.assigned",
        leadId: String(payload.leadId),
        providerId: String(payload.providerId),
        providerName: payload.providerName,
        providerEmail: payload.providerEmail ?? null,
        customerName: payload.customerName,
        mobileNumber: payload.mobileNumber,
        city: payload.city,
        serviceCode: payload.serviceCode,
        description: payload.description ?? null,
        timestamp: new Date().toISOString(),
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return {
        sent: false,
        channel: "WEBHOOK",
        recipientEmail: null,
        externalMessageId: null,
        errorMessage: `Notification webhook returned HTTP ${response.status}`,
      };
    }

    return {
      sent: true,
      channel: "WEBHOOK",
      recipientEmail: null,
      externalMessageId: null,
      errorMessage: null,
    };
  } catch (err) {
    return {
      sent: false,
      channel: "WEBHOOK",
      recipientEmail: null,
      externalMessageId: null,
      errorMessage: sanitizeErrorText(
        err instanceof Error
          ? `Notification delivery error: ${err.message}`
          : "Unknown notification delivery error."
      ),
    };
  }
}

/**
 * Primary channel: Resend email delivery when RESEND_API_KEY is configured.
 * Alternative channel: outbound HTTP POST when NOTIFICATION_WEBHOOK_URL is configured.
 * Otherwise records an honest FAILED entry so leads/assignments remain preserved
 * and can be retried later once a provider is configured.
 */
async function attemptExternalDelivery(
  payload: SingleDispatchPayload
): Promise<DeliveryAttemptResult> {
  const resendApiKey = getResendApiKey();
  if (resendApiKey) {
    return attemptResendEmailDelivery(payload, resendApiKey);
  }

  const webhookUrl = getNotificationWebhookUrl();
  if (webhookUrl) {
    return attemptWebhookDelivery(payload, webhookUrl);
  }

  return {
    sent: false,
    channel: "EMAIL",
    recipientEmail: payload.providerEmail?.trim().toLowerCase() || null,
    externalMessageId: null,
    errorMessage:
      "No external email/notification provider configured. Set RESEND_API_KEY (or optional NOTIFICATION_WEBHOOK_URL) in environment variables to enable live delivery.",
  };
}

export async function dispatchLeadNotifications(
  items: SingleDispatchPayload[]
): Promise<NotificationDispatchSummary> {
  const activeChannel = getActiveNotificationChannel();
  const providerConfigured = Boolean(activeChannel);
  let sent = 0;
  let failed = 0;
  const details: NotificationDispatchSummary["details"] = [];

  for (const item of items) {
    // Duplicate-send guard: never re-send a provider notification that is already SENT
    const existingLog = await NotificationLog.findOne({
      leadId: item.leadId,
      providerId: item.providerId,
    })
      .select("status recipientEmail externalMessageId retryCount channel")
      .lean();

    if (existingLog?.status === "SENT") {
      details.push({
        leadId: String(item.leadId),
        providerId: String(item.providerId),
        channel: (existingLog.channel === "WEBHOOK" ? "WEBHOOK" : "EMAIL"),
        recipientEmail: existingLog.recipientEmail ?? null,
        externalMessageId: existingLog.externalMessageId ?? null,
        status: "SENT",
        errorMessage: null,
        retryCount: existingLog.retryCount,
      });
      continue;
    }

    const delivery = await attemptExternalDelivery(item);
    const status: "SENT" | "FAILED" = delivery.sent ? "SENT" : "FAILED";
    const now = new Date();

    // Upsert keeps a single NotificationLog per (leadId, providerId) and increments retryCount
    const log = await NotificationLog.findOneAndUpdate(
      {
        leadId: item.leadId,
        providerId: item.providerId,
      },
      {
        $set: {
          assignmentId: item.assignmentId ?? null,
          channel: delivery.channel,
          recipientEmail: delivery.recipientEmail,
          externalMessageId: delivery.externalMessageId,
          status,
          errorMessage: delivery.errorMessage,
          lastAttemptAt: now,
        },
        $inc: { retryCount: 1 },
      },
      { upsert: true, new: true }
    );

    // Update assignment notificationStatus without creating duplicate assignments
    await LeadAssignment.updateOne(
      {
        leadId: item.leadId,
        providerId: item.providerId,
      },
      {
        $set: { notificationStatus: status },
      }
    );

    if (status === "SENT") sent += 1;
    else failed += 1;

    details.push({
      leadId: String(item.leadId),
      providerId: String(item.providerId),
      channel: delivery.channel,
      recipientEmail: delivery.recipientEmail,
      externalMessageId: delivery.externalMessageId,
      status,
      errorMessage: delivery.errorMessage,
      retryCount: log.retryCount,
    });
  }

  return {
    attempted: items.length,
    sent,
    failed,
    providerConfigured,
    channel: activeChannel ?? "NONE",
    details,
  };
}

export async function retryFailedNotifications(): Promise<NotificationDispatchSummary> {
  const failedLogs = await NotificationLog.find({
    status: { $in: ["FAILED", "PENDING"] },
  })
    .populate<{
      leadId: {
        _id: Types.ObjectId;
        customerName: string;
        mobileNumber: string;
        city: string;
        serviceCode: string;
        description: string;
      } | null;
      providerId: {
        _id: Types.ObjectId;
        name: string;
        email?: string;
      } | null;
    }>("leadId providerId")
    .lean();

  const payloads: SingleDispatchPayload[] = [];
  for (const log of failedLogs) {
    if (!log.leadId || !log.providerId) continue;
    payloads.push({
      leadId: log.leadId._id,
      providerId: log.providerId._id,
      assignmentId: log.assignmentId ?? null,
      customerName: log.leadId.customerName,
      mobileNumber: log.leadId.mobileNumber,
      city: log.leadId.city,
      serviceCode: log.leadId.serviceCode,
      description: log.leadId.description,
      providerName: log.providerId.name,
      providerEmail: log.providerId.email ?? null,
    });
  }

  const activeChannel = getActiveNotificationChannel();
  if (payloads.length === 0) {
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      providerConfigured: Boolean(activeChannel),
      channel: activeChannel ?? "NONE",
      details: [],
    };
  }

  return dispatchLeadNotifications(payloads);
}
