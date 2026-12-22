import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { AppError, getErrorMessage } from "@/lib/errors";
import { subscribeSchema } from "@/lib/validation";
import { createPendingSubscriptionPayment } from "@/services/paymentService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = subscribeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        details: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  try {
    await connectDB();
    const { payment, provider } = await createPendingSubscriptionPayment(parsed.data);

    return NextResponse.json(
      {
        success: true,
        message:
          "Pending subscription payment created. Subscription will NOT activate until a verified payment webhook is received.",
        payment: {
          id: String(payment._id),
          paymentReference: payment.paymentReference,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          planName: payment.planName,
          createdAt: payment.createdAt.toISOString(),
        },
        provider,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to create subscription payment.") },
      { status: 500 }
    );
  }
}
