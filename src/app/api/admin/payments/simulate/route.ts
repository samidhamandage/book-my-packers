import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { AppError, getErrorMessage } from "@/lib/errors";
import {
  createWebhookSignature,
  getWebhookSecret,
  isAdminRequestAuthorized,
} from "@/lib/security";
import { paymentWebhookSchema, simulatePaymentSchema } from "@/lib/validation";
import { Payment, PaymentEvent } from "@/models";
import {
  createPendingSubscriptionPayment,
  processVerifiedPaymentWebhook,
  validateIncomingWebhookSignature,
} from "@/services/paymentService";

export const dynamic = "force-dynamic";

/**
 * Server-side testing utility for /test-tools.
 * Signs payloads with WEBHOOK_SECRET exclusively on the server (never exposed to browser)
 * and runs them through the EXACT same signature validation & transactional webhook handler.
 */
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = simulatePaymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed.", details: parsed.error.issues },
      { status: 400 }
    );
  }

  const webhookSecret = getWebhookSecret();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "WEBHOOK_SECRET is not configured on the server. Add it to .env.local." },
      { status: 503 }
    );
  }

  try {
    await connectDB();

    const { providerNumber, outcome } = parsed.data;
    let paymentReference = parsed.data.paymentReference;
    let eventId = parsed.data.eventId;

    // For duplicate test, reuse the most recent processed PaymentEvent + Payment if none specified
    if (outcome === "duplicate") {
      if (!eventId || !paymentReference) {
        const lastEvent = await PaymentEvent.findOne({ processingStatus: "PROCESSED" })
          .sort({ createdAt: -1 })
          .populate<{ paymentId: { paymentReference: string } | null }>(
            "paymentId",
            "paymentReference"
          )
          .lean();

        if (!lastEvent || !lastEvent.paymentId) {
          return NextResponse.json(
            {
              error:
                "No processed payment event exists yet. Run 'Simulate Successful Payment' first, then trigger duplicate webhook.",
            },
            { status: 400 }
          );
        }
        eventId = lastEvent.eventId;
        paymentReference = lastEvent.paymentId.paymentReference;
      }
    } else if (!paymentReference) {
      // Create a genuine pending payment first (same as POST /api/subscribe)
      const created = await createPendingSubscriptionPayment({ providerNumber });
      paymentReference = created.payment.paymentReference;
    } else {
      const existing = await Payment.findOne({ paymentReference });
      if (!existing) {
        return NextResponse.json(
          { error: `Payment reference '${paymentReference}' not found.` },
          { status: 404 }
        );
      }
    }

    const eventType =
      outcome === "failed" ? "payment.failed" : "payment.succeeded";

    const payloadObj = {
      eventId: eventId ?? `evt_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      eventType,
      paymentReference,
      failureReason:
        outcome === "failed"
          ? "Simulated bank decline from admin testing panel."
          : undefined,
    };

    const rawBody = JSON.stringify(payloadObj);
    const signatureHeader =
      outcome === "invalid_signature"
        ? "0".repeat(64)
        : createWebhookSignature(rawBody, webhookSecret);

    // Execute the exact production webhook verification path
    const sigCheck = validateIncomingWebhookSignature(rawBody, signatureHeader);
    if (!sigCheck.ok) {
      return NextResponse.json({
        success: true,
        outcome,
        webhookHttpStatus: sigCheck.status,
        signatureValid: false,
        eventId: payloadObj.eventId,
        paymentReference,
        message: `Webhook correctly rejected with HTTP ${sigCheck.status}: ${sigCheck.error}`,
      });
    }

    const validatedPayload = paymentWebhookSchema.parse(payloadObj);
    const result = await processVerifiedPaymentWebhook(validatedPayload, rawBody);

    return NextResponse.json({
      success: true,
      outcome,
      webhookHttpStatus: result.httpStatus,
      signatureValid: true,
      ...result,
    });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to simulate webhook event.") },
      { status: 500 }
    );
  }
}
