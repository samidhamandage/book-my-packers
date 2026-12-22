import crypto from "crypto";
import { Types } from "mongoose";
import {
  DEFAULT_MONTHLY_QUOTA,
  DEFAULT_SUBSCRIPTION_AMOUNT_INR,
} from "@/lib/constants";
import { getCurrentQuotaMonth } from "@/lib/db";
import { AppError, isDuplicateKeyError, runInTransaction } from "@/lib/errors";
import { getWebhookSecret, verifyWebhookSignature } from "@/lib/security";
import { PaymentWebhookPayload } from "@/lib/validation";
import { IPayment, Payment, PaymentEvent, Provider } from "@/models";

export async function createPendingSubscriptionPayment(input: {
  providerId?: string;
  providerNumber?: number;
  amount?: number;
}): Promise<{
  payment: IPayment;
  provider: {
    id: string;
    name: string;
    providerNumber: number;
    subscriptionStatus: string;
  };
}> {
  const query = input.providerId
    ? { _id: new Types.ObjectId(input.providerId) }
    : { providerNumber: input.providerNumber };

  const provider = await Provider.findOne(query);
  if (!provider) {
    throw new AppError("Provider not found.", 404, "PROVIDER_NOT_FOUND");
  }

  const paymentReference = `PAY-${Date.now()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  const amount = input.amount ?? DEFAULT_SUBSCRIPTION_AMOUNT_INR;

  const payment = await Payment.create({
    providerId: provider._id,
    amount,
    currency: "INR",
    status: "PENDING",
    paymentReference,
    planName: `Monthly Lead Quota Plan (${DEFAULT_MONTHLY_QUOTA} Leads)`,
  });

  // Intentionally do NOT activate subscription or reset quota here.
  // Activation happens ONLY after a verified payment-success webhook event.
  return {
    payment,
    provider: {
      id: String(provider._id),
      name: provider.name,
      providerNumber: provider.providerNumber,
      subscriptionStatus: provider.subscriptionStatus,
    },
  };
}

export interface WebhookProcessResult {
  httpStatus: number;
  status: "processed" | "duplicate_ignored" | "already_succeeded_ignored" | "failed_recorded";
  alreadyProcessed: boolean;
  quotaReset: boolean;
  eventId: string;
  paymentReference: string;
  paymentStatus: string;
  provider?: {
    id: string;
    name: string;
    providerNumber: number;
    subscriptionStatus: string;
    monthlyQuota: number;
    monthlyLeadsReceived: number;
    active: boolean;
  };
  message: string;
}

export async function processVerifiedPaymentWebhook(
  payload: PaymentWebhookPayload,
  rawBody: string
): Promise<WebhookProcessResult> {
  const payloadHash = crypto.createHash("sha256").update(rawBody, "utf8").digest("hex");
  const currentMonth = getCurrentQuotaMonth();

  try {
    return await runInTransaction<WebhookProcessResult>(async (session) => {
      // 1. Check idempotency by unique eventId inside transaction
      const existingEvent = await PaymentEvent.findOne({ eventId: payload.eventId }).session(
        session
      );
      if (existingEvent) {
        const existingPayment = await Payment.findById(existingEvent.paymentId).session(session);
        return {
          httpStatus: 200,
          status: "duplicate_ignored",
          alreadyProcessed: true,
          quotaReset: false,
          eventId: payload.eventId,
          paymentReference: payload.paymentReference,
          paymentStatus: existingPayment?.status ?? "UNKNOWN",
          message: `Duplicate webhook event '${payload.eventId}' ignored. Quota was NOT reset again.`,
        };
      }

      // 2. Locate pending payment by unique paymentReference
      const payment = await Payment.findOne({
        paymentReference: payload.paymentReference,
      }).session(session);

      if (!payment) {
        throw new AppError(
          `Payment with reference '${payload.paymentReference}' not found.`,
          404,
          "PAYMENT_NOT_FOUND"
        );
      }

      // 3. Handle payment.failed
      if (payload.eventType === "payment.failed") {
        const shouldMarkFailed = payment.status !== "SUCCEEDED";
        if (shouldMarkFailed) {
          payment.status = "FAILED";
          payment.failureReason =
            payload.failureReason ?? "Payment failed notification received via webhook.";
          await payment.save({ session });
        }

        await PaymentEvent.create(
          [
            {
              eventId: payload.eventId,
              paymentId: payment._id,
              eventType: payload.eventType,
              processingStatus: shouldMarkFailed ? "PROCESSED" : "IGNORED",
              signatureValid: true,
              payloadHash,
              errorMessage: payload.failureReason ?? null,
            },
          ],
          { session }
        );

        return {
          httpStatus: 200,
          status: "failed_recorded",
          alreadyProcessed: false,
          quotaReset: false,
          eventId: payload.eventId,
          paymentReference: payment.paymentReference,
          paymentStatus: payment.status,
          message: shouldMarkFailed
            ? "Payment marked as FAILED. Provider subscription and quota were NOT changed."
            : "Payment had already succeeded; failure event was logged as IGNORED.",
        };
      }

      // 4. Guard against resetting quota twice even if a NEW eventId arrives for an already-succeeded payment
      if (payment.status === "SUCCEEDED") {
        await PaymentEvent.create(
          [
            {
              eventId: payload.eventId,
              paymentId: payment._id,
              eventType: payload.eventType,
              processingStatus: "IGNORED",
              signatureValid: true,
              payloadHash,
              errorMessage: "Payment was already marked SUCCEEDED; quota reset skipped.",
            },
          ],
          { session }
        );

        return {
          httpStatus: 200,
          status: "already_succeeded_ignored",
          alreadyProcessed: true,
          quotaReset: false,
          eventId: payload.eventId,
          paymentReference: payment.paymentReference,
          paymentStatus: payment.status,
          message:
            "Payment was already succeeded. Event recorded as IGNORED and quota was NOT reset again.",
        };
      }

      // 5. Verified payment.succeeded -> activate subscription and reset monthly quota to 10 atomically
      const provider = await Provider.findByIdAndUpdate(
        payment.providerId,
        {
          $set: {
            subscriptionStatus: "ACTIVE",
            active: true,
            monthlyQuota: DEFAULT_MONTHLY_QUOTA,
            monthlyLeadsReceived: 0,
            currentQuotaMonth: currentMonth,
          },
        },
        { session, new: true }
      );

      if (!provider) {
        throw new AppError("Associated provider not found.", 404, "PROVIDER_NOT_FOUND");
      }

      payment.status = "SUCCEEDED";
      payment.failureReason = null;
      payment.activatedAt = new Date();
      await payment.save({ session });

      await PaymentEvent.create(
        [
          {
            eventId: payload.eventId,
            paymentId: payment._id,
            eventType: payload.eventType,
            processingStatus: "PROCESSED",
            signatureValid: true,
            payloadHash,
            errorMessage: null,
          },
        ],
        { session }
      );

      return {
        httpStatus: 200,
        status: "processed",
        alreadyProcessed: false,
        quotaReset: true,
        eventId: payload.eventId,
        paymentReference: payment.paymentReference,
        paymentStatus: payment.status,
        provider: {
          id: String(provider._id),
          name: provider.name,
          providerNumber: provider.providerNumber,
          subscriptionStatus: provider.subscriptionStatus,
          monthlyQuota: provider.monthlyQuota,
          monthlyLeadsReceived: provider.monthlyLeadsReceived,
          active: provider.active,
        },
        message: `Payment verified. ${provider.name} subscription activated and monthly quota reset to ${DEFAULT_MONTHLY_QUOTA} (0 used).`,
      };
    });
  } catch (err) {
    // Handle race condition where two identical eventIds hit simultaneously and hit unique index
    if (isDuplicateKeyError(err)) {
      return {
        httpStatus: 200,
        status: "duplicate_ignored",
        alreadyProcessed: true,
        quotaReset: false,
        eventId: payload.eventId,
        paymentReference: payload.paymentReference,
        paymentStatus: "ALREADY_PROCESSED",
        message: `Duplicate webhook event '${payload.eventId}' blocked by unique database index. Quota was NOT reset again.`,
      };
    }
    throw err;
  }
}

export function validateIncomingWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): { ok: true } | { ok: false; status: number; error: string } {
  const secret = getWebhookSecret();
  if (!secret) {
    return {
      ok: false,
      status: 500,
      error: "WEBHOOK_SECRET is not configured on the server.",
    };
  }

  const valid = verifyWebhookSignature(rawBody, signatureHeader, secret);
  if (!valid) {
    return {
      ok: false,
      status: 401,
      error: "Invalid or missing webhook HMAC signature.",
    };
  }

  return { ok: true };
}
