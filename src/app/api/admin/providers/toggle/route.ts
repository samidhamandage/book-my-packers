import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getErrorMessage } from "@/lib/errors";
import { isAdminRequestAuthorized } from "@/lib/security";
import { updateProviderQuotaSchema } from "@/lib/validation";
import { Provider } from "@/models";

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateProviderQuotaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed.", details: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    await connectDB();

    const updateSet: Record<string, unknown> = {};
    if (typeof parsed.data.active === "boolean") {
      updateSet.active = parsed.data.active;
    }
    if (typeof parsed.data.monthlyLeadsReceived === "number") {
      updateSet.monthlyLeadsReceived = parsed.data.monthlyLeadsReceived;
    }
    if (typeof parsed.data.monthlyQuota === "number") {
      updateSet.monthlyQuota = parsed.data.monthlyQuota;
    }

    if (Object.keys(updateSet).length === 0) {
      return NextResponse.json(
        { error: "Provide at least one field to update (active, monthlyLeadsReceived, monthlyQuota)." },
        { status: 400 }
      );
    }

    const updated = await Provider.findOneAndUpdate(
      { providerNumber: parsed.data.providerNumber },
      { $set: updateSet },
      { new: true }
    );

    if (!updated) {
      return NextResponse.json({ error: "Provider not found." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: `${updated.name} updated.`,
      provider: {
        id: String(updated._id),
        name: updated.name,
        providerNumber: updated.providerNumber,
        active: updated.active,
        monthlyQuota: updated.monthlyQuota,
        monthlyLeadsReceived: updated.monthlyLeadsReceived,
        remainingQuota: Math.max(0, updated.monthlyQuota - updated.monthlyLeadsReceived),
        subscriptionStatus: updated.subscriptionStatus,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to update provider.") },
      { status: 500 }
    );
  }
}
