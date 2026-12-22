import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { SERVICE_CODES, ServiceCode } from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { AppError, getErrorMessage } from "@/lib/errors";
import { isAdminRequestAuthorized } from "@/lib/security";
import { generateLeadsSchema } from "@/lib/validation";
import { createAndAllocateLead } from "@/services/distributionService";

export const dynamic = "force-dynamic";

const SAMPLE_CITIES = [
  "Mumbai",
  "Pune",
  "Bengaluru",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Ahmedabad",
  "Jaipur",
  "Kolkata",
  "Indore",
];

const SAMPLE_NAMES = [
  "Aarav Sharma",
  "Priya Verma",
  "Rohan Patel",
  "Sneha Kulkarni",
  "Vikram Singh",
  "Ananya Deshmukh",
  "Karan Mehta",
  "Neha Joshi",
  "Arjun Nair",
  "Pooja Iyer",
  "Siddharth Rao",
  "Kavita Gupta",
];

function generateUniqueIndianMobile(seedIndex: number): string {
  const firstDigit = ["9", "8", "7", "6"][seedIndex % 4];
  const randomSuffix = String(crypto.randomInt(100000000, 999999999));
  return `${firstDigit}${randomSuffix}`;
}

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

  const parsed = generateLeadsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lead generation parameters.", details: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    await connectDB();

    const { count, serviceCode, concurrent } = parsed.data;
    const batchId = crypto.randomBytes(2).toString("hex").toUpperCase();
    const startTime = Date.now();

    const tasks = Array.from({ length: count }, (_, idx) => {
      const chosenService: ServiceCode =
        serviceCode ?? SERVICE_CODES[idx % SERVICE_CODES.length];
      const city = SAMPLE_CITIES[idx % SAMPLE_CITIES.length];
      const name = `${SAMPLE_NAMES[idx % SAMPLE_NAMES.length]} (Test ${batchId}-${idx + 1})`;
      const mobile = generateUniqueIndianMobile(idx + Math.floor(Math.random() * 100));
      const description = `Automated load-test enquiry #${idx + 1} (batch ${batchId}) for ${chosenService} relocation in ${city}.`;

      return async () => {
        try {
          const { lead, allocation } = await createAndAllocateLead({
            customerName: name,
            mobileNumber: mobile,
            city,
            serviceCode: chosenService,
            description,
          });
          return {
            ok: true as const,
            leadId: String(lead._id),
            mobileNumber: lead.mobileNumber,
            serviceCode: chosenService,
            status: allocation.status,
            pendingReason: allocation.pendingReason,
            assignedProviderNumbers: allocation.assignedProviders.map((p) => p.providerNumber),
          };
        } catch (err) {
          return {
            ok: false as const,
            mobileNumber: mobile,
            serviceCode: chosenService,
            error:
              err instanceof AppError
                ? err.message
                : getErrorMessage(err, "Lead creation failed."),
          };
        }
      };
    });

    let results;
    if (concurrent) {
      results = await Promise.all(tasks.map((fn) => fn()));
    } else {
      results = [];
      for (const fn of tasks) {
        results.push(await fn());
      }
    }

    const elapsedMs = Date.now() - startTime;
    const allocatedCount = results.filter((r) => r.ok && r.status === "ALLOCATED").length;
    const pendingCount = results.filter((r) => r.ok && r.status === "PENDING").length;
    const failedCount = results.filter((r) => !r.ok).length;

    const providerHits: Record<string, number> = {};
    for (const r of results) {
      if (r.ok && r.status === "ALLOCATED") {
        for (const num of r.assignedProviderNumbers) {
          const key = `Provider ${num}`;
          providerHits[key] = (providerHits[key] ?? 0) + 1;
        }
      }
    }

    return NextResponse.json({
      success: true,
      mode: concurrent ? "CONCURRENT" : "SEQUENTIAL",
      requested: count,
      elapsedMs,
      summary: {
        allocated: allocatedCount,
        pending: pendingCount,
        failed: failedCount,
        providerHits,
      },
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to generate test leads.") },
      { status: 500 }
    );
  }
}
