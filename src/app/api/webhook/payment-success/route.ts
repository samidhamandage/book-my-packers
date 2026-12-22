import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { AppError, getErrorMessage } from "@/lib/errors";
import { paymentWebhookSchema } from "@/lib/validation";
import {
  processVerifiedPaymentWebhook,
  validateIncomingWebhookSignature,
} from "@/services/paymentService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Failed to read webhook body." }, { status: 400 });
  }

  // Strictly verify HMAC-SHA256 signature against raw body bytes BEFORE processing
  const signatureHeader = request.headers.get("x-webhook-signature");
  const sigCheck = validateIncomingWebhookSignature(rawBody, signatureHeader);
  if (!sigCheck.ok) {
    return NextResponse.json(
      { error: sigCheck.error, signatureValid: false },
      { status: sigCheck.status }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON webhook payload." }, { status: 400 });
  }

  const parsed = paymentWebhookSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid webhook payload.",
        details: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  try {
    await connectDB();
    const result = await processVerifiedPaymentWebhook(parsed.data, rawBody);
    return NextResponse.json(
      {
        signatureValid: true,
        ...result,
      },
      { status: result.httpStatus }
    );
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to process payment webhook.") },
      { status: 500 }
    );
  }
}
