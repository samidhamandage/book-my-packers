import { SERVICE_CODES, SERVICE_LABEL_MAP, ServiceCode } from "@/lib/constants";
import { getCurrentQuotaMonth } from "@/lib/db";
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
import { Types } from "mongoose";

export interface ProviderStatDTO {
  id: string;
  name: string;
  providerNumber: number;
  servicesOffered: ServiceCode[];
  active: boolean;
  monthlyQuota: number;
  monthlyLeadsReceived: number;
  remainingQuota: number;
  currentQuotaMonth: string;
  subscriptionStatus: string;
  utilizationPercent: number;
  totalAssignmentsAllTime: number;
}

export interface DashboardLeadDTO {
  id: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: string;
  serviceName: string;
  description: string;
  allocationStatus: "PENDING" | "ALLOCATED";
  pendingReason: string | null;
  createdAt: string;
  allocatedAt: string | null;
  assignedProviders: Array<{
    providerId: string;
    providerName: string;
    providerNumber: number;
    isMandatory: boolean;
    notificationStatus: string;
    assignedAt: string;
  }>;
}

export async function getDashboardData(options: {
  search?: string;
  serviceCode?: string;
  providerNumber?: number;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(50, Math.max(1, options.limit ?? 10));
  const skip = (page - 1) * limit;
  const currentMonth = getCurrentQuotaMonth();

  const [services, providers, allTimeCounts, pendingLeadsCount, allocatedLeadsCount, failedNotifCount, failedAdminNotifCount, rotationStates] =
    await Promise.all([
      Service.find().sort({ code: 1 }).lean(),
      Provider.find().sort({ providerNumber: 1 }).lean(),
      LeadAssignment.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $group: { _id: "$providerId", count: { $sum: 1 } } },
      ]),
      Lead.countDocuments({ allocationStatus: "PENDING" }),
      Lead.countDocuments({ allocationStatus: "ALLOCATED" }),
      NotificationLog.countDocuments({ status: "FAILED" }),
      AdminNotificationLog.countDocuments({ status: "FAILED" }),
      AllocationState.find().sort({ key: 1 }).lean(),
    ]);

  const assignmentCountMap = new Map<string, number>();
  for (const row of allTimeCounts) {
    assignmentCountMap.set(String(row._id), row.count);
  }

  const providerStats: ProviderStatDTO[] = providers.map((p) => {
    const leadsThisMonth =
      p.currentQuotaMonth === currentMonth ? p.monthlyLeadsReceived : 0;
    const remaining = Math.max(0, p.monthlyQuota - leadsThisMonth);
    const utilization =
      p.monthlyQuota > 0
        ? Math.min(100, Math.round((leadsThisMonth / p.monthlyQuota) * 100))
        : 100;

    return {
      id: String(p._id),
      name: p.name,
      providerNumber: p.providerNumber,
      servicesOffered: p.servicesOffered,
      active: p.active,
      monthlyQuota: p.monthlyQuota,
      monthlyLeadsReceived: leadsThisMonth,
      remainingQuota: remaining,
      currentQuotaMonth: p.currentQuotaMonth,
      subscriptionStatus: p.subscriptionStatus,
      utilizationPercent: utilization,
      totalAssignmentsAllTime: assignmentCountMap.get(String(p._id)) ?? 0,
    };
  });

  // Build lead query filter
  const leadFilter: Record<string, unknown> = {};

  if (options.search && options.search.trim().length > 0) {
    const term = options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(term, "i");
    leadFilter.$or = [{ customerName: regex }, { mobileNumber: regex }, { city: regex }];
  }

  if (
    options.serviceCode &&
    SERVICE_CODES.includes(options.serviceCode as ServiceCode)
  ) {
    leadFilter.serviceCode = options.serviceCode;
  }

  if (options.status === "PENDING" || options.status === "ALLOCATED") {
    leadFilter.allocationStatus = options.status;
  }

  if (options.providerNumber && Number.isInteger(options.providerNumber)) {
    const targetProvider = providers.find(
      (p) => p.providerNumber === options.providerNumber
    );
    if (targetProvider) {
      const assignedLeadIds = await LeadAssignment.find({
        providerId: targetProvider._id,
      }).distinct("leadId");
      leadFilter._id = { $in: assignedLeadIds };
    } else {
      leadFilter._id = { $in: [] };
    }
  }

  const [totalLeadsFiltered, leads] = await Promise.all([
    Lead.countDocuments(leadFilter),
    Lead.find(leadFilter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const leadIds = leads.map((l) => l._id);
  const assignments =
    leadIds.length > 0
      ? await LeadAssignment.find({ leadId: { $in: leadIds } })
          .populate<{
            providerId: {
              _id: Types.ObjectId;
              name: string;
              providerNumber: number;
            } | null;
          }>("providerId", "name providerNumber")
          .lean()
      : [];

  const assignmentsByLead = new Map<string, DashboardLeadDTO["assignedProviders"]>();
  for (const a of assignments) {
    if (!a.providerId) continue;
    const key = String(a.leadId);
    const list = assignmentsByLead.get(key) ?? [];
    list.push({
      providerId: String(a.providerId._id),
      providerName: a.providerId.name,
      providerNumber: a.providerId.providerNumber,
      isMandatory: a.isMandatory,
      notificationStatus: a.notificationStatus,
      assignedAt: a.assignedAt.toISOString(),
    });
    assignmentsByLead.set(key, list);
  }

  for (const list of assignmentsByLead.values()) {
    list.sort((x, y) => x.providerNumber - y.providerNumber);
  }

  const leadDTOs: DashboardLeadDTO[] = leads.map((lead) => ({
    id: String(lead._id),
    customerName: lead.customerName,
    mobileNumber: lead.mobileNumber,
    city: lead.city,
    serviceCode: lead.serviceCode,
    serviceName: SERVICE_LABEL_MAP[lead.serviceCode] ?? lead.serviceCode,
    description: lead.description,
    allocationStatus: lead.allocationStatus,
    pendingReason: lead.pendingReason ?? null,
    createdAt: lead.createdAt.toISOString(),
    allocatedAt: lead.allocatedAt ? lead.allocatedAt.toISOString() : null,
    assignedProviders: assignmentsByLead.get(String(lead._id)) ?? [],
  }));

  return {
    timestamp: new Date().toISOString(),
    currentQuotaMonth: currentMonth,
    summary: {
      totalProviders: providerStats.length,
      activeProviders: providerStats.filter((p) => p.active).length,
      totalLeads: pendingLeadsCount + allocatedLeadsCount,
      allocatedLeads: allocatedLeadsCount,
      pendingLeads: pendingLeadsCount,
      failedNotifications: failedNotifCount,
      failedAdminNotifications: failedAdminNotifCount,
      totalRemainingQuota: providerStats.reduce((sum, p) => sum + p.remainingQuota, 0),
      totalMonthlyQuota: providerStats.reduce((sum, p) => sum + p.monthlyQuota, 0),
    },
    services: services.map((s) => ({
      id: String(s._id),
      name: s.name,
      code: s.code,
      description: s.description,
      active: s.active,
    })),
    providers: providerStats,
    rotationStates: rotationStates.map((r) => ({
      key: r.key,
      cursor: r.cursor,
      lastAssignedProviderNumbers: r.lastAssignedProviderNumbers,
      totalAllocations: r.totalAllocations,
      lastAllocatedAt: r.lastAllocatedAt ? r.lastAllocatedAt.toISOString() : null,
    })),
    leads: {
      items: leadDTOs,
      pagination: {
        page,
        limit,
        total: totalLeadsFiltered,
        totalPages: Math.max(1, Math.ceil(totalLeadsFiltered / limit)),
      },
    },
  };
}

export async function getAdminOverview() {
  const [
    dashboard,
    pendingLeads,
    failedNotifications,
    adminNotifications,
    recentPayments,
    recentPaymentEvents,
  ] = await Promise.all([
    getDashboardData({ page: 1, limit: 15 }),
    Lead.find({ allocationStatus: "PENDING" }).sort({ createdAt: -1 }).limit(50).lean(),
    NotificationLog.find({ status: { $in: ["FAILED", "PENDING"] } })
      .sort({ updatedAt: -1 })
      .limit(50)
      .populate<{
        leadId: { customerName: string; mobileNumber: string; serviceCode: string } | null;
        providerId: { name: string; providerNumber: number } | null;
      }>("leadId providerId")
      .lean(),
    AdminNotificationLog.find()
      .sort({ updatedAt: -1 })
      .limit(50)
      .populate<{
        leadId: {
          _id: Types.ObjectId;
          customerName: string;
          mobileNumber: string;
          city: string;
          serviceCode: string;
        } | null;
      }>("leadId", "customerName mobileNumber city serviceCode")
      .lean(),
    Payment.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate<{
          providerId: { name: string; providerNumber: number } | null;
        }>("providerId", "name providerNumber")
        .lean(),
      PaymentEvent.find()
        .sort({ createdAt: -1 })
        .limit(25)
        .populate<{
          paymentId: { paymentReference: string; status: string } | null;
        }>("paymentId", "paymentReference status")
        .lean(),
    ]);

  return {
    ...dashboard,
    pendingQueue: pendingLeads.map((l) => ({
      id: String(l._id),
      customerName: l.customerName,
      mobileNumber: l.mobileNumber,
      city: l.city,
      serviceCode: l.serviceCode,
      pendingReason: l.pendingReason,
      allocationAttempts: l.allocationAttempts,
      createdAt: l.createdAt.toISOString(),
    })),
    failedNotificationLogs: failedNotifications.map((n) => ({
      id: String(n._id),
      leadId: String(n.leadId ?? ""),
      customerName: n.leadId?.customerName ?? "Unknown",
      mobileNumber: n.leadId?.mobileNumber ?? "",
      serviceCode: n.leadId?.serviceCode ?? "",
      providerName: n.providerId?.name ?? "Unknown",
      channel: n.channel,
      status: n.status,
      errorMessage: n.errorMessage,
      retryCount: n.retryCount,
      lastAttemptAt: n.lastAttemptAt.toISOString(),
    })),
    adminNotificationLogs: adminNotifications.map((a) => ({
      id: String(a._id),
      leadId: a.leadId ? String(a.leadId._id) : "",
      customerName: a.leadId?.customerName ?? "Unknown",
      city: a.leadId?.city ?? "",
      serviceCode: a.leadId?.serviceCode ?? "",
      channel: a.channel,
      intendedRecipient: a.intendedRecipient ?? null,
      recipientEmail: a.recipientEmail ?? null,
      externalMessageId: a.externalMessageId ?? null,
      status: a.status,
      errorMessage: a.errorMessage ?? null,
      retryCount: a.retryCount,
      lastAttemptAt: a.lastAttemptAt.toISOString(),
      sentAt: a.sentAt ? a.sentAt.toISOString() : null,
    })),
    recentPayments: recentPayments.map((p) => ({
      id: String(p._id),
      paymentReference: p.paymentReference,
      providerName: p.providerId?.name ?? "Unknown",
      providerNumber: p.providerId?.providerNumber ?? null,
      amount: p.amount,
      currency: p.currency,
      status: p.status,
      failureReason: p.failureReason,
      activatedAt: p.activatedAt ? p.activatedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    recentPaymentEvents: recentPaymentEvents.map((e) => ({
      id: String(e._id),
      eventId: e.eventId,
      paymentReference: e.paymentId?.paymentReference ?? "Unknown",
      eventType: e.eventType,
      processingStatus: e.processingStatus,
      signatureValid: e.signatureValid,
      errorMessage: e.errorMessage,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
