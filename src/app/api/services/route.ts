import { NextResponse } from "next/server";
import { connectDB, isDatabaseConfigured } from "@/lib/db";
import { Service } from "@/models";
import { getErrorMessage } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: "MONGODB_URI is not configured. Configure MongoDB Atlas in .env.local to load services.",
        services: [],
      },
      { status: 503 }
    );
  }

  try {
    await connectDB();
    const services = await Service.find({ active: true })
      .sort({ code: 1 })
      .select("name code description active")
      .lean();

    return NextResponse.json({
      services: services.map((s) => ({
        id: String(s._id),
        name: s.name,
        code: s.code,
        description: s.description,
        active: s.active,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to load services from MongoDB.") },
      { status: 500 }
    );
  }
}
