import { connectDB, getCurrentQuotaMonth } from "@/lib/db";
import { DISTRIBUTION_RULES, PROVIDER_SEEDS, SERVICE_SEEDS } from "@/lib/constants";
import {
  AdminNotificationLog,
  AllocationState,
  Lead,
  LeadAssignment,
  NotificationLog,
  Payment,
  PaymentEvent,
  Provider,
  Service,
} from "@/models";

export interface SeedResult {
  servicesUpserted: number;
  providersUpserted: number;
  allocationStatesUpserted: number;
  currentQuotaMonth: string;
  totalServices: number;
  totalProviders: number;
}

export async function runSeed(): Promise<SeedResult> {
  await connectDB();

  // Ensure unique and dashboard query indexes exist before inserting/querying
  await Promise.all([
    Service.createIndexes(),
    Provider.createIndexes(),
    Lead.createIndexes(),
    LeadAssignment.createIndexes(),
    Payment.createIndexes(),
    PaymentEvent.createIndexes(),
    NotificationLog.createIndexes(),
    AdminNotificationLog.createIndexes(),
    AllocationState.createIndexes(),
  ]);

  const currentQuotaMonth = getCurrentQuotaMonth();

  let servicesUpserted = 0;
  for (const svc of SERVICE_SEEDS) {
    const res = await Service.updateOne(
      { code: svc.code },
      {
        $setOnInsert: {
          code: svc.code,
        },
        $set: {
          name: svc.name,
          description: svc.description,
          active: svc.active,
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) servicesUpserted += 1;
  }

  let providersUpserted = 0;
  for (const p of PROVIDER_SEEDS) {
    const res = await Provider.updateOne(
      { providerNumber: p.providerNumber },
      {
        $setOnInsert: {
          name: p.name,
          providerNumber: p.providerNumber,
          email: p.email,
          servicesOffered: [...p.servicesOffered],
          active: p.active,
          monthlyQuota: p.monthlyQuota,
          monthlyLeadsReceived: 0,
          currentQuotaMonth,
          subscriptionStatus: "ACTIVE",
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) {
      providersUpserted += 1;
    } else {
      // Safe idempotent backfill: only populate test email if provider has no email yet
      await Provider.updateOne(
        {
          providerNumber: p.providerNumber,
          $or: [{ email: { $exists: false } }, { email: null }, { email: "" }],
        },
        { $set: { email: p.email } }
      );
    }
  }

  let allocationStatesUpserted = 0;
  for (const rule of Object.values(DISTRIBUTION_RULES)) {
    const res = await AllocationState.updateOne(
      { key: rule.stateKey },
      {
        $setOnInsert: {
          key: rule.stateKey,
          cursor: 0,
          lastAssignedProviderNumbers: [],
          totalAllocations: 0,
          lastAllocatedAt: null,
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) allocationStatesUpserted += 1;
  }

  const [totalServices, totalProviders] = await Promise.all([
    Service.countDocuments(),
    Provider.countDocuments(),
  ]);

  return {
    servicesUpserted,
    providersUpserted,
    allocationStatesUpserted,
    currentQuotaMonth,
    totalServices,
    totalProviders,
  };
}
