"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";

interface ProviderStat {
  id: string;
  name: string;
  providerNumber: number;
  servicesOffered: string[];
  active: boolean;
  monthlyQuota: number;
  monthlyLeadsReceived: number;
  remainingQuota: number;
  currentQuotaMonth: string;
  subscriptionStatus: string;
  utilizationPercent: number;
  totalAssignmentsAllTime: number;
}

interface DashboardLead {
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

interface DashboardResponse {
  timestamp: string;
  currentQuotaMonth: string;
  summary: {
    totalProviders: number;
    activeProviders: number;
    totalLeads: number;
    allocatedLeads: number;
    pendingLeads: number;
    failedNotifications: number;
    totalRemainingQuota: number;
    totalMonthlyQuota: number;
  };
  providers: ProviderStat[];
  rotationStates: Array<{
    key: string;
    cursor: number;
    lastAssignedProviderNumbers: number[];
    totalAllocations: number;
    lastAllocatedAt: string | null;
  }>;
  leads: {
    items: DashboardLead[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

const POLL_INTERVAL_MS = 4000;

export function DashboardClient() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [serviceFilter, setServiceFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pollingEnabled, setPollingEnabled] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const inFlightRef = useRef(false);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      if (!silent) {
        setRefreshing(true);
      }

      try {
        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("limit", "10");
        if (searchQuery) params.set("search", searchQuery);
        if (serviceFilter) params.set("serviceCode", serviceFilter);
        if (statusFilter) params.set("status", statusFilter);
        if (providerFilter) params.set("providerNumber", String(providerFilter));

        const res = await fetch(`/api/dashboard?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();

        if (!res.ok) {
          setError(json.error ?? "Failed to fetch dashboard data.");
          return;
        }

        setData(json);
        setError(null);
        setLastSyncedAt(new Date());
      } catch {
        setError("Network error while connecting to dashboard API.");
      } finally {
        setLoading(false);
        setRefreshing(false);
        inFlightRef.current = false;
      }
    },
    [page, searchQuery, serviceFilter, statusFilter, providerFilter]
  );

  // Initial and filter-triggered fetch
  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchDashboard(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchDashboard]);

  // Automatic 4-second polling with cleanup on unmount
  useEffect(() => {
    if (!pollingEnabled) return;

    const intervalId = setInterval(() => {
      fetchDashboard(true);
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [pollingEnabled, fetchDashboard]);

  return (
    <div className="space-y-8">
      {/* Header Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            Live MongoDB Dashboard
          </span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Provider Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time quotas, provider statuses, and assigned leads polled every
            4 seconds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-sm">
            <span
              className={`h-2 w-2 rounded-full ${
                pollingEnabled
                  ? "animate-pulse bg-emerald-500"
                  : "bg-slate-400"
              }`}
            />
            {pollingEnabled ? "Live (4s)" : "Paused"}
            {lastSyncedAt && (
              <span className="text-slate-400">
                &bull; {lastSyncedAt.toLocaleTimeString()}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPollingEnabled((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {pollingEnabled ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Resume
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fetchDashboard(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Unable to load dashboard data</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Initial Loading State */}
      {loading && !data ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 text-slate-500">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="mt-3 text-sm font-medium">
            Loading live provider statistics from MongoDB...
          </p>
        </div>
      ) : (
        <>
          {/* Summary Stats */}
          {data && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Active Providers
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {data.summary.activeProviders}
                  <span className="text-base font-medium text-slate-400">
                    /{data.summary.totalProviders}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Quota Month: {data.currentQuotaMonth}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Allocated Leads
                </p>
                <p className="mt-2 text-3xl font-bold text-emerald-600">
                  {data.summary.allocatedLeads}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Out of {data.summary.totalLeads} total enquiries
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Pending Allocations
                </p>
                <p className="mt-2 text-3xl font-bold text-amber-600">
                  {data.summary.pendingLeads}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Failed notifications: {data.summary.failedNotifications}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Remaining Quota Pool
                </p>
                <p className="mt-2 text-3xl font-bold text-blue-600">
                  {data.summary.totalRemainingQuota}
                  <span className="text-base font-medium text-slate-400">
                    /{data.summary.totalMonthlyQuota}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Combined capacity across all providers
                </p>
              </div>
            </div>
          )}

          {/* All 8 Providers Grid */}
          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-blue-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  Providers ({data?.providers.length ?? 0})
                </h2>
              </div>
              {providerFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setProviderFilter(null);
                    setPage(1);
                  }}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Clear Provider {providerFilter} filter
                </button>
              )}
            </div>

            {data && data.providers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                No providers found in MongoDB. Run{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">
                  npm run seed
                </code>{" "}
                to seed all 8 providers and 3 services.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {data?.providers.map((provider) => {
                  const isSelected = providerFilter === provider.providerNumber;
                  const isFull = provider.remainingQuota === 0;
                  const barColor = !provider.active
                    ? "bg-slate-400"
                    : isFull
                    ? "bg-red-500"
                    : provider.utilizationPercent >= 80
                    ? "bg-amber-500"
                    : "bg-blue-600";

                  return (
                    <button
                      type="button"
                      key={provider.id}
                      onClick={() => {
                        setProviderFilter(
                          isSelected ? null : provider.providerNumber
                        );
                        setPage(1);
                      }}
                      className={`rounded-xl border bg-white p-5 text-left shadow-sm transition hover:border-blue-300 ${
                        isSelected
                          ? "border-blue-600 ring-2 ring-blue-500/20"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            {provider.name}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Sub: {provider.subscriptionStatus}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            provider.active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {provider.active ? "Active" : "Inactive"}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {provider.servicesOffered.map((code) => (
                          <span
                            key={code}
                            className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
                          >
                            {code.replace("_", " ")}
                          </span>
                        ))}
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center">
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-slate-400">
                            Quota
                          </p>
                          <p className="text-sm font-bold text-slate-900">
                            {provider.monthlyQuota}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-slate-400">
                            Received
                          </p>
                          <p className="text-sm font-bold text-slate-900">
                            {provider.monthlyLeadsReceived}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-slate-400">
                            Left
                          </p>
                          <p
                            className={`text-sm font-bold ${
                              isFull ? "text-red-600" : "text-emerald-600"
                            }`}
                          >
                            {provider.remainingQuota}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                          <span>Monthly Usage</span>
                          <span className="font-semibold text-slate-700">
                            {provider.utilizationPercent}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${provider.utilizationPercent}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Persistent Rotation State Strip */}
          {data && data.rotationStates.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Persistent Fair-Rotation State (Stored in MongoDB)
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {data.rotationStates.map((st) => (
                  <div
                    key={st.key}
                    className="rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <p className="font-semibold text-slate-800">{st.key}</p>
                    <p className="mt-1 text-slate-600">
                      Next Cursor: <strong>{st.cursor}</strong> &bull; Total
                      Allocations: <strong>{st.totalAllocations}</strong>
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      Last Optional:{" "}
                      {st.lastAssignedProviderNumbers.length > 0
                        ? st.lastAssignedProviderNumbers
                            .map((n) => `P${n}`)
                            .join(", ")
                        : "None yet"}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Assigned Leads Table */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Assigned &amp; Pending Leads
                </h2>
                <p className="text-xs text-slate-500">
                  Showing {data?.leads.items.length ?? 0} of{" "}
                  {data?.leads.pagination.total ?? 0} matching lead(s)
                  {providerFilter ? ` for Provider ${providerFilter}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search name or mobile..."
                    className="w-56 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <select
                  value={serviceFilter}
                  onChange={(e) => {
                    setServiceFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">All Services</option>
                  <option value="SERVICE_1">Service 1</option>
                  <option value="SERVICE_2">Service 2</option>
                  <option value="SERVICE_3">Service 3</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">All Statuses</option>
                  <option value="ALLOCATED">Allocated</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
            </div>

            {data && data.leads.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <Inbox className="h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  No leads found
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Submit a customer enquiry or generate test leads in Admin Test
                  Tools to see live assignments here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">City</th>
                      <th className="px-5 py-3">Service</th>
                      <th className="px-5 py-3">Description</th>
                      <th className="px-5 py-3">Status &amp; Providers</th>
                      <th className="px-5 py-3">Date Received</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data?.leads.items.map((lead) => (
                      <tr key={lead.id} className="align-top hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-900">
                            {lead.customerName}
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-slate-500">
                            {lead.mobileNumber}
                          </p>
                        </td>
                        <td className="px-5 py-4 text-slate-700">{lead.city}</td>
                        <td className="px-5 py-4">
                          <span className="inline-flex rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                            {lead.serviceName}
                          </span>
                        </td>
                        <td className="max-w-xs px-5 py-4 text-xs leading-relaxed text-slate-600">
                          {lead.description}
                        </td>
                        <td className="px-5 py-4">
                          {lead.allocationStatus === "ALLOCATED" ? (
                            <div className="space-y-1.5">
                              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Allocated ({lead.assignedProviders.length})
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {lead.assignedProviders.map((ap) => (
                                  <span
                                    key={ap.providerId}
                                    title={`${ap.providerName} (${
                                      ap.isMandatory ? "Mandatory" : "Rotating"
                                    }) — Notification: ${ap.notificationStatus}`}
                                    className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${
                                      ap.isMandatory
                                        ? "bg-slate-900 text-white"
                                        : "bg-slate-100 text-slate-700"
                                    }`}
                                  >
                                    P{ap.providerNumber}
                                    {ap.isMandatory ? "★" : ""}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="max-w-xs space-y-1">
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                                <Clock className="h-3 w-3" />
                                Pending
                              </span>
                              {lead.pendingReason && (
                                <p className="text-[11px] leading-snug text-amber-800">
                                  {lead.pendingReason}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">
                          {new Date(lead.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {data && data.leads.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 text-xs text-slate-600">
                <span>
                  Page <strong>{data.leads.pagination.page}</strong> of{" "}
                  <strong>{data.leads.pagination.totalPages}</strong> (
                  {data.leads.pagination.total} leads)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= data.leads.pagination.totalPages}
                    onClick={() =>
                      setPage((p) =>
                        Math.min(data.leads.pagination.totalPages, p + 1)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
