import { Types } from "mongoose";
import { isDuplicateKeyError } from "@/lib/errors";
import { sanitizeResendError, sendEmailWithRateLimit } from "@/lib/resendClient";
import {
  AdminNotificationLog,
  Lead,
  LeadAssignment,
} from "@/models";

export type AdminNotificationChannel = "EMAIL" | "WEBHOOK";

export interface AdminAssignedProviderSummary {
  id: string;
  name: string;
  providerNumber: number;
  email?: string | null;
  isMandatory: boolean;
  monthlyLeadsReceived: number;
  monthlyQuota: number;
}

export interface AdminSummaryPayload {
  leadId: Types.ObjectId | string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: string;
  description?: string;
  allocatedAt: Date | string;
  assignedProviders: AdminAssignedProviderSummary[];
}

export interface AdminNotificationResult {
  leadId: string;
  attempted: boolean;
  skippedDuplicate: boolean;
  channel: AdminNotificationChannel | "NONE";
  intendedRecipient: string | null;
  recipientEmail: string | null;
  externalMessageId: string | null;
  status: "SENT" | "FAILED" | "SKIPPED";
  errorMessage: string | null;
  retryCount: number;
}

export interface AdminNotificationRetrySummary {
  attempted: number;
  sent: number;
  failed: number;
  skippedDuplicate: number;
  providerConfigured: boolean;
  channel: AdminNotificationChannel | "NONE";
  details: AdminNotificationResult[];
}

const DEFAULT_EMAIL_FROM = "Prowider <onboarding@resend.dev>";
const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STALE_SENDING_MS = 2 * 60 * 1000; // 2 minutes crash recovery window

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

function getAdminNotificationEmail(): string | null {
  const email = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  return email && email.length > 0 ? email : null;
}

function getNotificationWebhookUrl(): string | null {
  const url = process.env.NOTIFICATION_WEBHOOK_URL?.trim();
  return url && url.length > 0 ? url : null;
}

export function getActiveAdminNotificationChannel(): AdminNotificationChannel | null {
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
  safe = safe.replace(/re_[A-Za-z0-9_]{8,}/g, "[REDACTED_KEY]");
  return safe.slice(0, 500);
}

function buildAdminSummaryEmail(
  payload: AdminSummaryPayload,
  intendedAdminEmail: string,
  isTestRedirect: boolean
) {
  const allocatedIso =
    payload.allocatedAt instanceof Date
      ? payload.allocatedAt.toISOString()
      : new Date(payload.allocatedAt).toISOString();
  const desc = payload.description?.trim() || "No additional description provided.";

  // Sort mandatory providers first, then by providerNumber
  const sortedProviders = [...payload.assignedProviders].sort((a, b) => {
    if (a.isMandatory !== b.isMandatory) return a.isMandatory ? -1 : 1;
    return a.providerNumber - b.providerNumber;
  });

  const mandatoryCount = sortedProviders.filter((p) => p.isMandatory).length;
  const rotatingCount = sortedProviders.length - mandatoryCount;
  const roleSummary = `${mandatoryCount} Mandatory + ${rotatingCount} Rotating`;

  const subject = `[Admin Summary] ${payload.serviceCode} Lead Allocated — ${payload.city} (${String(payload.leadId).slice(-6)})`;

  const testBannerHtml = isTestRedirect
    ? `<p style="margin:0 0 16px;padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;color:#92400e;font-size:12px;">
        <strong>Development Test Redirect:</strong> Intended admin email was <code>${escapeHtml(intendedAdminEmail)}</code>. Routed via <code>EMAIL_TEST_TO</code>.
      </p>`
    : "";

  const providerRowsHtml = sortedProviders
    .map((p) => {
      const roleLabel = p.isMandatory ? "Mandatory" : "Rotating";
      const badgeStyle = p.isMandatory
        ? "background:#dbeafe;color:#1d4ed8;"
        : "background:#f1f5f9;color:#475569;";
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${escapeHtml(p.name)} (#${p.providerNumber})</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;">
            <span style="display:inline-block;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:600;${badgeStyle}">${roleLabel}</span>
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:12px;color:#334155;">${p.monthlyLeadsReceived}/${p.monthlyQuota}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">${escapeHtml(p.email || "—")}</td>
        </tr>`;
    })
    .join("");

  const html = `
    <div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
        <h2 style="margin:0 0 6px;color:#0f172a;font-size:20px;">Lead Allocation Summary (Admin)</h2>
        <p style="margin:0 0 18px;color:#475569;font-size:13px;">
          A new lead was committed and distributed to <strong>${sortedProviders.length} providers</strong> (${escapeHtml(roleSummary)}).
        </p>
        ${testBannerHtml}
        <h3 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;">Customer &amp; Lead Details</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
          <tr><td style="padding:7px 0;color:#64748b;width:150px;">Lead ID</td><td style="padding:7px 0;font-family:monospace;color:#0f172a;">${escapeHtml(String(payload.leadId))}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Allocation Time</td><td style="padding:7px 0;font-family:monospace;color:#0f172a;">${escapeHtml(allocatedIso)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Service</td><td style="padding:7px 0;font-weight:600;color:#1d4ed8;">${escapeHtml(payload.serviceCode)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Customer Name</td><td style="padding:7px 0;font-weight:600;color:#0f172a;">${escapeHtml(payload.customerName)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Mobile Number</td><td style="padding:7px 0;font-family:monospace;color:#0f172a;">${escapeHtml(payload.mobileNumber)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">City</td><td style="padding:7px 0;color:#0f172a;">${escapeHtml(payload.city)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;vertical-align:top;">Requirement</td><td style="padding:7px 0;color:#334155;">${escapeHtml(desc)}</td></tr>
        </table>

        <h3 style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;">Assigned Providers (${escapeHtml(roleSummary)})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;">
          <thead>
            <tr style="background:#f8fafc;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;">
              <th style="padding:8px;border-bottom:1px solid #e2e8f0;">Provider</th>
              <th style="padding:8px;border-bottom:1px solid #e2e8f0;">Role</th>
              <th style="padding:8px;border-bottom:1px solid #e2e8f0;">Quota</th>
              <th style="padding:8px;border-bottom:1px solid #e2e8f0;">Email</th>
            </tr>
          </thead>
          <tbody>
            ${providerRowsHtml}
          </tbody>
        </table>
      </div>
      <p style="margin:12px 0 0;color:#94a3b8;font-size:11px;text-align:center;">
        Prowider &bull; Book My Packers Admin Allocation Summary
      </p>
    </div>
  `.trim();

  const textLines = [
    `Lead Allocation Summary (Admin) — Prowider (Book My Packers)`,
    `Distribution: ${sortedProviders.length} providers (${roleSummary})`,
    ...(isTestRedirect
      ? [`[TEST REDIRECT] Intended admin email: ${intendedAdminEmail}`]
      : []),
    `Lead ID: ${String(payload.leadId)}`,
    `Allocation Time: ${allocatedIso}`,
    `Service: ${payload.serviceCode}`,
    `Customer Name: ${payload.customerName}`,
    `Mobile Number: ${payload.mobileNumber}`,
    `City: ${payload.city}`,
    `Requirement: ${desc}`,
    ``,
    `Assigned Providers:`,
    ...sortedProviders.map(
      (p) =>
        `- ${p.name} (#${p.providerNumber}) [${p.isMandatory ? "MANDATORY" : "ROTATING"}] | Quota: ${p.monthlyLeadsReceived}/${p.monthlyQuota} | Email: ${p.email || "not set"}`
    ),
  ];

  return { subject, html, text: textLines.join("\n") };
}

/**
 * Atomically claims the unique AdminNotificationLog row for `leadId` so repeated
 * processing or concurrent retries never send duplicate admin summary emails.
 */
async function claimAdminLogForSend(leadId: Types.ObjectId | string): Promise<{
  claimed: boolean;
  retryCount: number;
  existingStatus?: string;
}> {
  const existing = await AdminNotificationLog.findOne({ leadId }).lean();
  if (existing?.status === "SENT") {
    return {
      claimed: false,
      retryCount: existing.retryCount,
      existingStatus: "SENT",
    };
  }

  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_SENDING_MS);

  try {
    const claimedDoc = await AdminNotificationLog.findOneAndUpdate(
      {
        leadId,
        $or: [
          { status: { $in: ["PENDING", "FAILED"] } },
          { status: "SENDING", lastAttemptAt: { $lt: staleBefore } },
        ],
      },
      {
        $set: {
          status: "SENDING",
          lastAttemptAt: now,
        },
        $inc: { retryCount: 1 },
      },
      { new: true }
    );

    if (claimedDoc) {
      return { claimed: true, retryCount: claimedDoc.retryCount };
    }

    // No existing doc -> attempt atomic insert (protected by unique leadId index)
    if (!existing) {
      const [created] = await AdminNotificationLog.create([
        {
          leadId,
          channel: getActiveAdminNotificationChannel() ?? "EMAIL",
          status: "SENDING",
          retryCount: 1,
          lastAttemptAt: now,
        },
      ]);
      return { claimed: true, retryCount: created.retryCount };
    }

    // Existing row is actively SENDING or already SENT
    return {
      claimed: false,
      retryCount: existing.retryCount,
      existingStatus: existing.status,
    };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const latest = await AdminNotificationLog.findOne({ leadId }).lean();
      return {
        claimed: false,
        retryCount: latest?.retryCount ?? 0,
        existingStatus: latest?.status ?? "SENDING",
      };
    }
    throw err;
  }
}

/**
 * Sends exactly ONE admin summary email per successfully allocated lead.
 * Uses the existing Resend configuration (and EMAIL_TEST_TO redirect in dev),
 * with optional NOTIFICATION_WEBHOOK_URL fallback when RESEND_API_KEY is unset.
 * Failures are always recorded in AdminNotificationLog and never throw to callers.
 */
export async function dispatchAdminAllocationSummary(
  payload: AdminSummaryPayload
): Promise<AdminNotificationResult> {
  const leadIdStr = String(payload.leadId);
  const intendedAdminEmail = getAdminNotificationEmail()?.toLowerCase() ?? null;
  const activeChannel = getActiveAdminNotificationChannel();

  let claim: { claimed: boolean; retryCount: number; existingStatus?: string };
  try {
    claim = await claimAdminLogForSend(payload.leadId);
  } catch (err) {
    return {
      leadId: leadIdStr,
      attempted: false,
      skippedDuplicate: false,
      channel: activeChannel ?? "NONE",
      intendedRecipient: intendedAdminEmail,
      recipientEmail: null,
      externalMessageId: null,
      status: "FAILED",
      errorMessage: sanitizeErrorText(
        err instanceof Error
          ? `Failed to claim admin notification log: ${err.message}`
          : "Failed to claim admin notification log."
      ),
      retryCount: 0,
    };
  }

  if (!claim.claimed) {
    return {
      leadId: leadIdStr,
      attempted: false,
      skippedDuplicate: true,
      channel: activeChannel ?? "NONE",
      intendedRecipient: intendedAdminEmail,
      recipientEmail: null,
      externalMessageId: null,
      status: "SKIPPED",
      errorMessage: null,
      retryCount: claim.retryCount,
    };
  }

  let channel: AdminNotificationChannel = activeChannel ?? "EMAIL";
  let recipientEmail: string | null = null;
  let externalMessageId: string | null = null;
  let errorMessage: string | null = null;
  let sent = false;

  const resendApiKey = getResendApiKey();
  const webhookUrl = getNotificationWebhookUrl();

  if (resendApiKey) {
    channel = "EMAIL";
    const testOverride = getEmailTestOverride();

    if (!intendedAdminEmail) {
      errorMessage =
        "ADMIN_NOTIFICATION_EMAIL is not configured in environment variables.";
    } else if (!isValidEmail(intendedAdminEmail)) {
      errorMessage =
        "ADMIN_NOTIFICATION_EMAIL is not a valid email address.";
    } else if (testOverride && !isValidEmail(testOverride)) {
      errorMessage =
        "EMAIL_TEST_TO is set in environment variables but is not a valid email address.";
    } else {
      recipientEmail = testOverride ?? intendedAdminEmail;
      const emailContent = buildAdminSummaryEmail(
        payload,
        intendedAdminEmail,
        Boolean(testOverride)
      );

      try {
        const contextLabel = `admin:lead:${String(payload.leadId).slice(-6)}`;
        const { response } = await sendEmailWithRateLimit(
          resendApiKey,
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
          const baseMsg = sanitizeResendError(
            error.message || "Resend API rejected the admin summary email.",
            resendApiKey
          );
          const isSandboxRestriction =
            /only send testing emails|verify a domain|testing email address|example\.com/i.test(
              baseMsg
            );
          const hint = isSandboxRestriction
            ? " Hint: In Resend test mode (onboarding@resend.dev), set EMAIL_TEST_TO to your verified Resend account email in .env.local, or verify a custom domain in Resend."
            : "";
          errorMessage = `Resend error (${error.name ?? "api_error"}): ${baseMsg}${hint}`;
        } else if (!data?.id) {
          errorMessage =
            "Resend did not return a message ID confirming admin email acceptance.";
        } else {
          sent = true;
          externalMessageId = data.id;
        }
      } catch (err) {
        errorMessage = sanitizeErrorText(
          err instanceof Error
            ? `Resend admin delivery exception: ${err.message}`
            : "Unknown Resend admin delivery exception."
        );
      }
    }
  } else if (webhookUrl) {
    channel = "WEBHOOK";
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const allocatedIso =
        payload.allocatedAt instanceof Date
          ? payload.allocatedAt.toISOString()
          : new Date(payload.allocatedAt).toISOString();

      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "lead.allocated.admin_summary",
          leadId: leadIdStr,
          allocatedAt: allocatedIso,
          adminEmail: intendedAdminEmail,
          customerName: payload.customerName,
          mobileNumber: payload.mobileNumber,
          city: payload.city,
          serviceCode: payload.serviceCode,
          description: payload.description ?? null,
          assignedProviders: payload.assignedProviders.map((p) => ({
            id: p.id,
            name: p.name,
            providerNumber: p.providerNumber,
            email: p.email ?? null,
            role: p.isMandatory ? "MANDATORY" : "ROTATING",
            monthlyLeadsReceived: p.monthlyLeadsReceived,
            monthlyQuota: p.monthlyQuota,
          })),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        errorMessage = `Admin notification webhook returned HTTP ${response.status}`;
      } else {
        sent = true;
      }
    } catch (err) {
      errorMessage = sanitizeErrorText(
        err instanceof Error
          ? `Admin webhook delivery error: ${err.message}`
          : "Unknown admin webhook delivery error."
      );
    }
  } else {
    errorMessage =
      "No external email/notification provider configured. Set RESEND_API_KEY and ADMIN_NOTIFICATION_EMAIL (or optional NOTIFICATION_WEBHOOK_URL) in environment variables.";
  }

  const finalStatus: "SENT" | "FAILED" = sent ? "SENT" : "FAILED";
  const finishedAt = new Date();

  try {
    await AdminNotificationLog.updateOne(
      { leadId: payload.leadId },
      {
        $set: {
          channel,
          intendedRecipient: intendedAdminEmail,
          recipientEmail,
          externalMessageId,
          status: finalStatus,
          errorMessage,
          lastAttemptAt: finishedAt,
          ...(sent ? { sentAt: finishedAt } : {}),
        },
      }
    );
  } catch {
    // Log update failure must never propagate and disrupt lead allocation
  }

  return {
    leadId: leadIdStr,
    attempted: true,
    skippedDuplicate: false,
    channel: activeChannel ?? "NONE",
    intendedRecipient: intendedAdminEmail,
    recipientEmail,
    externalMessageId,
    status: finalStatus,
    errorMessage,
    retryCount: claim.retryCount,
  };
}

/**
 * Safely retries only FAILED or PENDING admin summary notification logs.
 * Explicitly skips SENT logs and uses atomic claims to prevent duplicates.
 */
export async function retryFailedAdminNotifications(): Promise<AdminNotificationRetrySummary> {
  const activeChannel = getActiveAdminNotificationChannel();
  const pendingLogs = await AdminNotificationLog.find({
    status: { $in: ["FAILED", "PENDING"] },
  })
    .select("leadId")
    .lean();

  if (pendingLogs.length === 0) {
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      skippedDuplicate: 0,
      providerConfigured: Boolean(activeChannel),
      channel: activeChannel ?? "NONE",
      details: [],
    };
  }

  let sent = 0;
  let failed = 0;
  let skippedDuplicate = 0;
  let attempted = 0;
  const details: AdminNotificationResult[] = [];

  for (const log of pendingLogs) {
    const lead = await Lead.findById(log.leadId).lean();
    if (!lead || lead.allocationStatus !== "ALLOCATED") {
      continue;
    }

    const assignments = await LeadAssignment.find({ leadId: lead._id })
      .populate<{
        providerId: {
          _id: Types.ObjectId;
          name: string;
          providerNumber: number;
          email?: string;
          monthlyLeadsReceived: number;
          monthlyQuota: number;
        } | null;
      }>("providerId", "name providerNumber email monthlyLeadsReceived monthlyQuota")
      .lean();

    const assignedProviders: AdminAssignedProviderSummary[] = assignments
      .filter((a) => Boolean(a.providerId))
      .map((a) => ({
        id: String(a.providerId!._id),
        name: a.providerId!.name,
        providerNumber: a.providerId!.providerNumber,
        email: a.providerId!.email ?? null,
        isMandatory: a.isMandatory,
        monthlyLeadsReceived: a.providerId!.monthlyLeadsReceived,
        monthlyQuota: a.providerId!.monthlyQuota,
      }));

    if (assignedProviders.length === 0) {
      continue;
    }

    const outcome = await dispatchAdminAllocationSummary({
      leadId: lead._id,
      customerName: lead.customerName,
      mobileNumber: lead.mobileNumber,
      city: lead.city,
      serviceCode: lead.serviceCode,
      description: lead.description,
      allocatedAt: lead.allocatedAt ?? lead.updatedAt ?? lead.createdAt,
      assignedProviders,
    });

    details.push(outcome);
    if (outcome.skippedDuplicate) {
      skippedDuplicate += 1;
    } else {
      attempted += 1;
      if (outcome.status === "SENT") sent += 1;
      else failed += 1;
    }
  }

  return {
    attempted,
    sent,
    failed,
    skippedDuplicate,
    providerConfigured: Boolean(activeChannel),
    channel: activeChannel ?? "NONE",
    details,
  };
}
