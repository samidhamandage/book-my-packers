import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { AppError, getErrorMessage, isDuplicateKeyError } from "@/lib/errors";
import { createLeadSchema } from "@/lib/validation";
import { createAndAllocateLead } from "@/services/distributionService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = createLeadSchema.safeParse(rawBody);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return NextResponse.json(
      {
        error: "Validation failed. Please check the highlighted fields.",
        fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    await connectDB();
    const { lead, allocation } = await createAndAllocateLead(parsed.data);

    return NextResponse.json(
      {
        success: true,
        message:
          allocation.status === "ALLOCATED"
            ? `Enquiry submitted and automatically distributed to ${allocation.assignedProviders.length} providers.`
            : `Enquiry saved in pending allocation queue. ${allocation.pendingReason ?? ""}`.trim(),
        lead: {
          id: String(lead._id),
          customerName: lead.customerName,
          mobileNumber: lead.mobileNumber,
          city: lead.city,
          serviceCode: lead.serviceCode,
          description: lead.description,
          allocationStatus: lead.allocationStatus,
          pendingReason: lead.pendingReason,
          createdAt: lead.createdAt.toISOString(),
        },
        allocation,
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
    if (isDuplicateKeyError(err)) {
      return NextResponse.json(
        {
          error:
            "An enquiry for this mobile number and service type already exists. Please select a different service.",
          code: "DUPLICATE_LEAD",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to save and distribute lead.") },
      { status: 500 }
    );
  }
}
