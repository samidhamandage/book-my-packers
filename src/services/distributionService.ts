import { Types } from "mongoose";
import {
  DISTRIBUTION_RULES,
  REQUIRED_PROVIDERS_PER_LEAD,
  ServiceCode,
} from "@/lib/constants";
import { getCurrentQuotaMonth } from "@/lib/db";
import { AppError, isDuplicateKeyError, runInTransaction } from "@/lib/errors";
import {
  AllocationState,
  ILead,
  IProvider,
  Lead,
  LeadAssignment,
  Provider,
} from "@/models";
import {
  dispatchLeadNotifications,
  NotificationDispatchSummary,
} from "@/services/notificationService";
import {
  AdminNotificationResult,
  dispatchAdminAllocationSummary,
} from "@/services/adminNotificationService";

export interface AllocationOutcome {
  leadId: string;
  serviceCode: ServiceCode;
  status: "ALLOCATED" | "PENDING";
  pendingReason: string | null;
  assignedProviders: Array<{
    id: string;
    name: string;
    providerNumber: number;
    isMandatory: boolean;
    monthlyLeadsReceived: number;
    monthlyQuota: number;
  }>;
  notificationSummary: NotificationDispatchSummary | null;
  adminNotificationSummary: AdminNotificationResult | null;
  alreadyAllocated?: boolean;
}

interface TransactionResult {
  status: "ALLOCATED" | "PENDING";
  alreadyAllocated?: boolean;
  pendingReason: string | null;
  lead: {
    _id: Types.ObjectId;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: ServiceCode;
    description?: string;
    allocatedAt?: Date | null;
  };
  assignedProviders: Array<{
    id: string;
    assignmentId: string;
    name: string;
    email?: string;
    providerNumber: number;
    isMandatory: boolean;
    monthlyLeadsReceived: number;
    monthlyQuota: number;
  }>;
}

function describeIneligibility(provider: IProvider): string | null {
  if (!provider.active) {
    return `${provider.name} is inactive`;
  }
  if (provider.monthlyLeadsReceived >= provider.monthlyQuota) {
    return `${provider.name} quota exhausted (${provider.monthlyLeadsReceived}/${provider.monthlyQuota})`;
  }
  return null;
}

/**
 * Ensures any provider whose stored quota month is older than currentMonth
 * is atomically rolled over to 0 leads for the new month within the transaction.
 */
async function rolloverProviderMonthIfNeeded(
  provider: IProvider,
  currentMonth: string,
  session: import("mongoose").ClientSession
): Promise<IProvider> {
  if (provider.currentQuotaMonth === currentMonth) {
    return provider;
  }

  const updated = await Provider.findOneAndUpdate(
    { _id: provider._id, currentQuotaMonth: provider.currentQuotaMonth },
    {
      $set: {
        currentQuotaMonth: currentMonth,
        monthlyLeadsReceived: 0,
      },
    },
    { session, new: true }
  );

  return updated ?? provider;
}

/**
 * Allocates an existing Lead to EXACTLY 3 distinct eligible providers using:
 * - Mandatory provider rules per service (never silently replaced)
 * - Persistent MongoDB-backed fair round-robin rotation for optional providers
 * - MongoDB multi-document transaction + atomic conditional quota increments
 * - Zero partial assignments; rolls back on any error
 * - Post-commit notification dispatch so notification failures never roll back assignments
 */
export async function allocateLeadById(leadId: string | Types.ObjectId): Promise<AllocationOutcome> {
  const currentMonth = getCurrentQuotaMonth();

  const txResult = await runInTransaction<TransactionResult>(async (session) => {
    const lead = await Lead.findById(leadId).session(session);
    if (!lead) {
      throw new AppError("Lead not found for allocation.", 404, "LEAD_NOT_FOUND");
    }

    // Idempotency guard: if lead is already allocated, return existing assignments
    if (lead.allocationStatus === "ALLOCATED") {
      const existingAssignments = await LeadAssignment.find({ leadId: lead._id })
        .populate<{ providerId: IProvider }>("providerId")
        .session(session);

      return {
        status: "ALLOCATED",
        alreadyAllocated: true,
        pendingReason: null,
        lead: {
          _id: lead._id,
          customerName: lead.customerName,
          mobileNumber: lead.mobileNumber,
          city: lead.city,
          serviceCode: lead.serviceCode,
        },
        assignedProviders: existingAssignments
          .filter((a) => Boolean(a.providerId))
          .map((a) => ({
            id: String(a.providerId._id),
            assignmentId: String(a._id),
            name: a.providerId.name,
            providerNumber: a.providerId.providerNumber,
            isMandatory: a.isMandatory,
            monthlyLeadsReceived: a.providerId.monthlyLeadsReceived,
            monthlyQuota: a.providerId.monthlyQuota,
          })),
      };
    }

    const rule = DISTRIBUTION_RULES[lead.serviceCode];
    if (!rule) {
      throw new AppError(
        `No distribution rule configured for service code ${lead.serviceCode}.`,
        400,
        "INVALID_SERVICE_RULE"
      );
    }

    // Load all providers involved in this service's rule inside the transaction
    const relevantNumbers = [...rule.mandatory, ...rule.optionalPool];
    const providerDocs = await Provider.find({
      providerNumber: { $in: relevantNumbers },
    })
      .sort({ providerNumber: 1 })
      .session(session);

    const providerMap = new Map<number, IProvider>();
    for (const p of providerDocs) {
      const rolled = await rolloverProviderMonthIfNeeded(p, currentMonth, session);
      providerMap.set(rolled.providerNumber, rolled);
    }

    // 1. Validate mandatory providers strictly — NEVER silently replace them
    const mandatoryProviders: IProvider[] = [];
    const mandatoryReasons: string[] = [];

    for (const num of rule.mandatory) {
      const p = providerMap.get(num);
      if (!p) {
        mandatoryReasons.push(`Mandatory Provider ${num} is not found in database`);
        continue;
      }
      if (!p.servicesOffered.includes(lead.serviceCode)) {
        mandatoryReasons.push(`Mandatory ${p.name} does not offer ${lead.serviceCode}`);
        continue;
      }
      const reason = describeIneligibility(p);
      if (reason) {
        mandatoryReasons.push(`Mandatory ${reason}`);
        continue;
      }
      mandatoryProviders.push(p);
    }

    if (mandatoryReasons.length > 0) {
      const pendingReason = `Pending allocation: ${mandatoryReasons.join("; ")}.`;
      lead.allocationStatus = "PENDING";
      lead.pendingReason = pendingReason;
      lead.allocationAttempts += 1;
      await lead.save({ session });

      return {
        status: "PENDING",
        pendingReason,
        lead: {
          _id: lead._id,
          customerName: lead.customerName,
          mobileNumber: lead.mobileNumber,
          city: lead.city,
          serviceCode: lead.serviceCode,
        },
        assignedProviders: [],
      };
    }

    // 2. Load persistent fair-rotation state from MongoDB (never in-memory)
    let state = await AllocationState.findOne({ key: rule.stateKey }).session(session);
    if (!state) {
      const created = await AllocationState.create(
        [
          {
            key: rule.stateKey,
            cursor: 0,
            lastAssignedProviderNumbers: [],
            totalAllocations: 0,
            lastAllocatedAt: null,
          },
        ],
        { session }
      );
      state = created[0];
    }

    // 3. Select required optional providers using persistent circular fair rotation
    const poolNumbers = [...rule.optionalPool];
    const poolLength = poolNumbers.length;
    const startCursor = state.cursor % poolLength;
    const mandatoryIdSet = new Set(mandatoryProviders.map((p) => String(p._id)));

    const selectedOptional: IProvider[] = [];
    const optionalUnavailableReasons: string[] = [];
    let lastPickedPoolIndex = startCursor - 1;

    for (let offset = 0; offset < poolLength && selectedOptional.length < rule.optionalCount; offset++) {
      const poolIndex = (startCursor + offset) % poolLength;
      const num = poolNumbers[poolIndex];
      const candidate = providerMap.get(num);

      if (!candidate) {
        optionalUnavailableReasons.push(`Provider ${num} not found`);
        continue;
      }
      if (mandatoryIdSet.has(String(candidate._id))) {
        continue;
      }
      if (!candidate.servicesOffered.includes(lead.serviceCode)) {
        optionalUnavailableReasons.push(`${candidate.name} does not offer ${lead.serviceCode}`);
        continue;
      }
      const ineligibility = describeIneligibility(candidate);
      if (ineligibility) {
        optionalUnavailableReasons.push(ineligibility);
        continue;
      }

      selectedOptional.push(candidate);
      lastPickedPoolIndex = poolIndex;
    }

    if (selectedOptional.length < rule.optionalCount) {
      const detail =
        optionalUnavailableReasons.length > 0
          ? ` (${optionalUnavailableReasons.join("; ")})`
          : "";
      const pendingReason = `Pending allocation: insufficient eligible optional providers for ${lead.serviceCode}. Needed ${rule.optionalCount}, found ${selectedOptional.length}${detail}.`;

      lead.allocationStatus = "PENDING";
      lead.pendingReason = pendingReason;
      lead.allocationAttempts += 1;
      await lead.save({ session });

      return {
        status: "PENDING",
        pendingReason,
        lead: {
          _id: lead._id,
          customerName: lead.customerName,
          mobileNumber: lead.mobileNumber,
          city: lead.city,
          serviceCode: lead.serviceCode,
        },
        assignedProviders: [],
      };
    }

    // 4. Verify strictly 3 distinct providers selected before any mutation
    const combined = [
      ...mandatoryProviders.map((p) => ({ provider: p, isMandatory: true })),
      ...selectedOptional.map((p) => ({ provider: p, isMandatory: false })),
    ];

    const distinctIds = new Set(combined.map((item) => String(item.provider._id)));
    if (combined.length !== REQUIRED_PROVIDERS_PER_LEAD || distinctIds.size !== REQUIRED_PROVIDERS_PER_LEAD) {
      throw new AppError(
        "Allocation invariant violated: must select exactly 3 distinct providers.",
        500,
        "ALLOCATION_INVARIANT_ERROR"
      );
    }

    // 5. Atomically increment monthlyLeadsReceived with strict quota guard for ALL 3 providers
    const updatedAssignments: TransactionResult["assignedProviders"] = [];
    const now = new Date();

    for (const entry of combined) {
      const updatedProvider = await Provider.findOneAndUpdate(
        {
          _id: entry.provider._id,
          active: true,
          $expr: { $lt: ["$monthlyLeadsReceived", "$monthlyQuota"] },
        },
        {
          $inc: { monthlyLeadsReceived: 1 },
        },
        { session, new: true }
      );

      if (!updatedProvider) {
        // Throws inside transaction so ALL previous updates roll back cleanly
        throw new AppError(
          `Quota or availability changed concurrently for ${entry.provider.name}. Transaction rolled back.`,
          409,
          "CONCURRENT_QUOTA_CONFLICT"
        );
      }

      const [assignmentDoc] = await LeadAssignment.create(
        [
          {
            leadId: lead._id,
            providerId: updatedProvider._id,
            isMandatory: entry.isMandatory,
            assignedAt: now,
            notificationStatus: "PENDING",
          },
        ],
        { session }
      );

      updatedAssignments.push({
        id: String(updatedProvider._id),
        assignmentId: String(assignmentDoc._id),
        name: updatedProvider.name,
        email: updatedProvider.email,
        providerNumber: updatedProvider.providerNumber,
        isMandatory: entry.isMandatory,
        monthlyLeadsReceived: updatedProvider.monthlyLeadsReceived,
        monthlyQuota: updatedProvider.monthlyQuota,
      });
    }

    // 6. Persist next fair-rotation cursor atomically inside the same transaction
    const nextCursor = (lastPickedPoolIndex + 1) % poolLength;
    state.cursor = nextCursor;
    state.lastAssignedProviderNumbers = selectedOptional.map((p) => p.providerNumber);
    state.totalAllocations += 1;
    state.lastAllocatedAt = now;
    await state.save({ session });

    // 7. Mark lead ALLOCATED inside the same transaction
    lead.allocationStatus = "ALLOCATED";
    lead.pendingReason = null;
    lead.allocatedAt = now;
    lead.allocationAttempts += 1;
    await lead.save({ session });

    return {
      status: "ALLOCATED",
      pendingReason: null,
      lead: {
        _id: lead._id,
        customerName: lead.customerName,
        mobileNumber: lead.mobileNumber,
        city: lead.city,
        serviceCode: lead.serviceCode,
        description: lead.description,
        allocatedAt: now,
      },
      assignedProviders: updatedAssignments,
    };
  });

  // 8. Dispatch notifications AFTER transaction commit so failures never roll back assignments
  let notificationSummary: NotificationDispatchSummary | null = null;
  let adminNotificationSummary: AdminNotificationResult | null = null;
  if (txResult.status === "ALLOCATED" && !txResult.alreadyAllocated) {
    notificationSummary = await dispatchLeadNotifications(
      txResult.assignedProviders.map((p) => ({
        leadId: txResult.lead._id,
        providerId: p.id,
        assignmentId: p.assignmentId,
        customerName: txResult.lead.customerName,
        mobileNumber: txResult.lead.mobileNumber,
        city: txResult.lead.city,
        serviceCode: txResult.lead.serviceCode,
        description: txResult.lead.description,
        providerName: p.name,
        providerEmail: p.email ?? null,
      }))
    );

    try {
      adminNotificationSummary = await dispatchAdminAllocationSummary({
        leadId: txResult.lead._id,
        customerName: txResult.lead.customerName,
        mobileNumber: txResult.lead.mobileNumber,
        city: txResult.lead.city,
        serviceCode: txResult.lead.serviceCode,
        description: txResult.lead.description,
        allocatedAt: txResult.lead.allocatedAt ?? new Date(),
        assignedProviders: txResult.assignedProviders.map((p) => ({
          id: p.id,
          name: p.name,
          providerNumber: p.providerNumber,
          email: p.email ?? null,
          isMandatory: p.isMandatory,
          monthlyLeadsReceived: p.monthlyLeadsReceived,
          monthlyQuota: p.monthlyQuota,
        })),
      });
    } catch {
      // Admin email failure must NEVER roll back or fail a committed allocation
      adminNotificationSummary = null;
    }
  }

  return {
    leadId: String(txResult.lead._id),
    serviceCode: txResult.lead.serviceCode,
    status: txResult.status,
    pendingReason: txResult.pendingReason,
    alreadyAllocated: txResult.alreadyAllocated,
    assignedProviders: txResult.assignedProviders.map((p) => ({
      id: p.id,
      name: p.name,
      providerNumber: p.providerNumber,
      isMandatory: p.isMandatory,
      monthlyLeadsReceived: p.monthlyLeadsReceived,
      monthlyQuota: p.monthlyQuota,
    })),
    notificationSummary,
    adminNotificationSummary,
  };
}

/**
 * Creates a new Lead in MongoDB (enforcing compound unique index on mobileNumber + serviceCode)
 * and immediately invokes the automatic lead distribution engine.
 */
export async function createAndAllocateLead(input: {
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: ServiceCode;
  description: string;
}): Promise<{ lead: ILead; allocation: AllocationOutcome }> {
  let lead: ILead;

  try {
    lead = await Lead.create({
      customerName: input.customerName,
      mobileNumber: input.mobileNumber,
      city: input.city,
      serviceCode: input.serviceCode,
      description: input.description,
      allocationStatus: "PENDING",
      pendingReason: "Queued for automatic allocation.",
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(
        `An enquiry for ${input.mobileNumber} and ${input.serviceCode} already exists. Duplicate enquiries for the same service are not allowed.`,
        409,
        "DUPLICATE_LEAD"
      );
    }
    throw err;
  }

  const allocation = await allocateLeadById(lead._id);
  const refreshedLead = (await Lead.findById(lead._id)) ?? lead;

  return { lead: refreshedLead, allocation };
}

/**
 * Retries all currently PENDING leads sequentially to avoid unnecessary self-contention.
 */
export async function retryPendingAllocations(): Promise<{
  totalPendingChecked: number;
  newlyAllocated: number;
  stillPending: number;
  results: AllocationOutcome[];
}> {
  const pendingLeads = await Lead.find({ allocationStatus: "PENDING" })
    .sort({ createdAt: 1 })
    .select("_id")
    .lean();

  const results: AllocationOutcome[] = [];
  let newlyAllocated = 0;
  let stillPending = 0;

  for (const lead of pendingLeads) {
    const outcome = await allocateLeadById(lead._id);
    results.push(outcome);
    if (outcome.status === "ALLOCATED") newlyAllocated += 1;
    else stillPending += 1;
  }

  return {
    totalPendingChecked: pendingLeads.length,
    newlyAllocated,
    stillPending,
    results,
  };
}
