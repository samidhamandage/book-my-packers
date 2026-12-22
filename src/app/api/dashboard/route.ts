import { NextRequest, NextResponse } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { getErrorMessage } from "@/lib/errors";
import { getDashboardData } from "@/services/dashboardService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: "MONGODB_URI is not configured. Add your MongoDB Atlas connection string to .env.local.",
        configured: false,
      },
      { status: 503 }
    );
  }

  try {
    await connectDB();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const serviceCode = searchParams.get("serviceCode") ?? undefined;
    const status = searchParams.get("status") ?? undefined;
    const providerNumberRaw = searchParams.get("providerNumber");
    const providerNumber =
      providerNumberRaw && /^\d+$/.test(providerNumberRaw)
        ? Number(providerNumberRaw)
        : undefined;
    const page = Number(searchParams.get("page") ?? "1") || 1;
    const limit = Number(searchParams.get("limit") ?? "10") || 10;

    const data = await getDashboardData({
      search,
      serviceCode,
      status,
      providerNumber,
      page,
      limit,
    });

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to fetch dashboard data from MongoDB.") },
      { status: 500 }
    );
  }
}
