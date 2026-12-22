"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";

interface ProviderQuotaRow {
  id: string;
  name: string;
  providerNumber: number;
  servicesOffered: string[];
  active: boolean;
  monthlyQuota: number;
  monthlyLeadsReceived: number;
  remainingQuota: number;
  subscriptionStatus: string;
}

interface PendingLeadRow {
  id: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: string;
  pendingReason: string | null;
  allocationAttempts: number;
  createdAt: string;
}

interface FailedNotifRow {
  id: string;
  customerName: string;
  mobileNumber: string;
  serviceCode: string;
  providerName: string;
  channel: string;
  status: string;
  errorMessage: string | null;
  retryCount: number;
  lastAttemptAt: string;
}

interface PaymentRow {
  id: string;
  paymentReference: string;
  providerName: string;
  providerNumber: number | null;
  amount: number;
  currency: string;
  status: string;
  failureReason: string | null;
  activatedAt: string | null;
  createdAt: string;
}

interface PaymentEventRow {
  id: string;
  eventId: string;
  paymentReference: string;
  eventType: string;
  processingStatus: string;
  signatureValid: boolean;
  errorMessage: string | null;
  createdAt: string;
}

interface AdminNotifRow {
  id: string;
  leadId: string;
  customerName: string;
  city: string;
  serviceCode: string;
  channel: string;
  intendedRecipient: string | null;
  recipientEmail: string | null;
  externalMessageId: string | null;
  status: string;
  errorMessage: string | null;
  retryCount: number;
  lastAttemptAt: string;
  sentAt: string | null;
}

interface AdminOverview {
  providers: ProviderQuotaRow[];
  pendingQueue: PendingLeadRow[];
  failedNotificationLogs: FailedNotifRow[];
  adminNotificationLogs: AdminNotifRow[];
  recentPayments: PaymentRow[];
  recentPaymentEvents: PaymentEventRow[];
  summary: {
    allocatedLeads: number;
    pendingLeads: number;
    failedNotifications: number;
    failedAdminNotifications: number;
    totalLeads: number;
  };
}

interface LastApiResult {
  action: string;
  httpStatus: number;
  ok: boolean;
  timestamp: string;
  data: unknown;
}

export function TestToolsClient({
  initialAuthenticated,
  adminConfigured,
}: {
  initialAuthenticated: boolean;
  adminConfigured: boolean;
}) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [secretInput, setSecretInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState<string>("");
  const [selectedProviderNum, setSelectedProviderNum] = useState<number>(1);
  const [lastResult, setLastResult] = useState<LastApiResult | null>(null);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const data = await res.json();
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) {
        setOverviewError(data.error ?? "Failed to load admin overview.");
        return;
      }
      setOverview(data);
    } catch {
      setOverviewError("Network error while loading admin overview.");
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    const timer = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(timer);
  }, [authenticated, loadOverview]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: secretInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Authentication failed.");
        return;
      }
      setSecretInput("");
      setAuthenticated(true);
    } catch {
      setAuthError("Network error during login.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setOverview(null);
    setLastResult(null);
  }

  async function runAction(
    actionKey: string,
    label: string,
    url: string,
    payload?: unknown
  ) {
    setBusyAction(actionKey);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      const data = await res.json();
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      setLastResult({
        action: label,
        httpStatus: res.status,
        ok: res.ok,
        timestamp: new Date().toLocaleTimeString(),
        data,
      });
      await loadOverview();
    } catch (err) {
      setLastResult({
        action: label,
        httpStatus: 0,
        ok: false,
        timestamp: new Date().toLocaleTimeString(),
        data: { error: err instanceof Error ? err.message : "Network error" },
      });
    } finally {
      setBusyAction(null);
    }
  }

  if (!authenticated) {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">
            Admin Authentication
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            This testing panel is protected server-side using{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">
              ADMIN_SECRET
            </code>
            . Secrets are never exposed to the browser.
          </p>

          {!adminConfigured && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>ADMIN_SECRET</strong> is not configured on the server.
                Set it in <code>.env.local</code> and restart the dev server.
              </span>
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="adminSecret"
                className="block text-sm font-semibold text-slate-800"
              >
                Admin Secret
              </label>
              <input
                id="adminSecret"
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                required
                placeholder="Enter server ADMIN_SECRET"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {authError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              {authLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                "Unlock Test Tools"
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isBusy = busyAction !== null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Server-Authenticated Admin Panel
          </span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Testing &amp; Operations Panel
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Execute real concurrency tests, webhook security checks, quota
            resets, and recovery retries against MongoDB Atlas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              runAction("seed", "Run Idempotent Seed", "/api/admin/seed")
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Database className="h-3.5 w-3.5" />
            {busyAction === "seed" ? "Seeding..." : "Run Seed"}
          </button>
          <button
            type="button"
            onClick={loadOverview}
            disabled={overviewLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${overviewLoading ? "animate-spin" : ""}`}
            />
            Refresh Data
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {overviewError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <span>{overviewError}</span>
        </div>
      )}

      {/* Action Panels */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* 1-3: Lead Generation & Concurrency */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Lead Generation &amp; Concurrency
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Submits real leads through the transactional distribution engine.
          </p>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Target Service
            </label>
            <select
              value={selectedService}
              onChange={(e) => setSelectedService(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="">Rotate All Services (1, 2, 3)</option>
              <option value="SERVICE_1">Service 1 Only</option>
              <option value="SERVICE_2">Service 2 Only</option>
              <option value="SERVICE_3">Service 3 Only</option>
            </select>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction("gen-1", "Generate 1 Test Lead", "/api/admin/leads/generate", {
                  count: 1,
                  serviceCode: selectedService || undefined,
                  concurrent: false,
                })
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {busyAction === "gen-1" && <Loader2 className="h-4 w-4 animate-spin" />}
              1. Generate 1 Test Lead
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "gen-10",
                  "Generate 10 Concurrent Leads",
                  "/api/admin/leads/generate",
                  {
                    count: 10,
                    serviceCode: selectedService || undefined,
                    concurrent: true,
                  }
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
            >
              {busyAction === "gen-10" && <Loader2 className="h-4 w-4 animate-spin" />}
              2. Generate 10 Leads Simultaneously
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "gen-20",
                  "Generate 20 Concurrent Leads",
                  "/api/admin/leads/generate",
                  {
                    count: 20,
                    serviceCode: selectedService || undefined,
                    concurrent: true,
                  }
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              {busyAction === "gen-20" && <Loader2 className="h-4 w-4 animate-spin" />}
              3. Generate 20 Leads Simultaneously
            </button>
          </div>
        </section>

        {/* 4-7: Subscription & Webhook Security */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Payments &amp; Webhook Security
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Signs webhooks server-side using WEBHOOK_SECRET and executes the
            real HMAC verification path.
          </p>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Target Provider
            </label>
            <select
              value={selectedProviderNum}
              onChange={(e) => setSelectedProviderNum(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Provider {n}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "pay-ok",
                  `Simulate Successful Payment (Provider ${selectedProviderNum})`,
                  "/api/admin/payments/simulate",
                  { providerNumber: selectedProviderNum, outcome: "success" }
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busyAction === "pay-ok" && <Loader2 className="h-4 w-4 animate-spin" />}
              4. Simulate Successful Payment
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "pay-fail",
                  `Simulate Failed Payment (Provider ${selectedProviderNum})`,
                  "/api/admin/payments/simulate",
                  { providerNumber: selectedProviderNum, outcome: "failed" }
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
            >
              {busyAction === "pay-fail" && <Loader2 className="h-4 w-4 animate-spin" />}
              5. Simulate Failed Payment
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "pay-dup",
                  "Trigger Duplicate Webhook Event",
                  "/api/admin/payments/simulate",
                  { providerNumber: selectedProviderNum, outcome: "duplicate" }
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              {busyAction === "pay-dup" && <Loader2 className="h-4 w-4 animate-spin" />}
              6. Trigger Duplicate Webhook Event
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "pay-bad-sig",
                  "Test Invalid Webhook Signature",
                  "/api/admin/payments/simulate",
                  {
                    providerNumber: selectedProviderNum,
                    outcome: "invalid_signature",
                  }
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
            >
              {busyAction === "pay-bad-sig" && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              7. Test Invalid Webhook Signature
            </button>
          </div>
        </section>

        {/* 10-11: Recovery & Retries */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <BellRing className="h-5 w-5 text-amber-600" />
            <h2 className="text-base font-bold text-slate-900">
              Recovery &amp; Retry Actions
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Retry pending leads after quota reset or provider activation, and
            retry failed notifications without creating duplicate assignments.
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 text-center">
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">
                Pending Leads
              </p>
              <p className="mt-1 text-xl font-bold text-amber-600">
                {overview?.summary.pendingLeads ?? 0}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">
                Provider Fails
              </p>
              <p className="mt-1 text-xl font-bold text-red-600">
                {overview?.summary.failedNotifications ?? 0}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">
                Admin Fails
              </p>
              <p className="mt-1 text-xl font-bold text-red-600">
                {overview?.summary.failedAdminNotifications ?? 0}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "retry-alloc",
                  "Retry Pending Allocations",
                  "/api/admin/allocations/retry"
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busyAction === "retry-alloc" && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              10. Retry Pending Allocations
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                runAction(
                  "retry-notif",
                  "Retry Failed Notifications",
                  "/api/admin/notifications/retry"
                )
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              {busyAction === "retry-notif" && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              11. Retry Failed Notifications
            </button>
          </div>
        </section>
      </div>

      {/* Live API Result Output */}
      {lastResult && (
        <section className="rounded-2xl border border-slate-200 bg-slate-950 p-5 text-slate-100 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              {lastResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-400" />
              )}
              <span className="text-sm font-semibold">{lastResult.action}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`rounded px-2 py-0.5 font-mono font-semibold ${
                  lastResult.ok
                    ? "bg-emerald-900/60 text-emerald-300"
                    : "bg-red-900/60 text-red-300"
                }`}
              >
                HTTP {lastResult.httpStatus || "ERR"}
              </span>
              <span className="text-slate-400">{lastResult.timestamp}</span>
            </div>
          </div>
          <pre className="mt-3 max-h-80 overflow-auto text-xs leading-relaxed text-slate-200">
            {JSON.stringify(lastResult.data, null, 2)}
          </pre>
        </section>
      )}

      {/* 8. Provider Quotas Table + Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">
            8. Provider Quotas &amp; Availability Controls
          </h2>
          <p className="text-xs text-slate-500">
            Toggle a mandatory provider inactive or exhaust its quota to verify
            that leads stay in Pending Allocation without partial assignments.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Provider</th>
                <th className="px-5 py-3">Services</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Quota Usage</th>
                <th className="px-5 py-3">Subscription</th>
                <th className="px-5 py-3">Test Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview?.providers.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3 font-semibold text-slate-900">
                    {p.name}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {p.servicesOffered.join(", ")}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        p.active
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {p.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-800">
                    {p.monthlyLeadsReceived} / {p.monthlyQuota}{" "}
                    <span className="text-slate-400">
                      ({p.remainingQuota} left)
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {p.subscriptionStatus}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(
                            `toggle-${p.providerNumber}`,
                            `${p.active ? "Deactivate" : "Activate"} ${p.name}`,
                            "/api/admin/providers/toggle",
                            {
                              providerNumber: p.providerNumber,
                              active: !p.active,
                            }
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {p.active ? "Set Inactive" : "Set Active"}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(
                            `exhaust-${p.providerNumber}`,
                            `Set ${p.name} Quota Full (10/10)`,
                            "/api/admin/providers/toggle",
                            {
                              providerNumber: p.providerNumber,
                              monthlyLeadsReceived: p.monthlyQuota,
                            }
                          )
                        }
                        className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                      >
                        Exhaust Quota
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {overview && overview.providers.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-8 text-center text-xs text-slate-500"
                  >
                    No providers found. Click &ldquo;Run Seed&rdquo; above to
                    populate all 8 providers.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 9. Pending Allocations */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Clock className="h-4 w-4 text-amber-600" />
            9. Pending Allocations Queue ({overview?.pendingQueue.length ?? 0})
          </h2>
        </div>
        {overview && overview.pendingQueue.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-slate-500">
            No pending leads in queue.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Service</th>
                  <th className="px-5 py-3">Attempts</th>
                  <th className="px-5 py-3">Pending Reason</th>
                  <th className="px-5 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview?.pendingQueue.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">
                        {item.customerName}
                      </p>
                      <p className="font-mono text-slate-500">
                        {item.mobileNumber}
                      </p>
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-700">
                      {item.serviceCode}
                    </td>
                    <td className="px-5 py-3">{item.allocationAttempts}</td>
                    <td className="max-w-md px-5 py-3 text-amber-800">
                      {item.pendingReason}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Separate Admin Summary Notification Logs */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Admin Summary Notification Logs (
            {overview?.adminNotificationLogs.length ?? 0})
          </h2>
          <p className="text-xs text-slate-500">
            Stored separately from provider logs with a unique{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              leadId
            </code>{" "}
            index so each allocated lead sends strictly one admin summary email.
          </p>
        </div>
        {overview && overview.adminNotificationLogs.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-slate-500">
            No admin summary notification logs recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Lead / Customer</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Message ID</th>
                  <th className="px-4 py-3">Retries</th>
                  <th className="px-4 py-3">Error / Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview?.adminNotificationLogs.map((a) => (
                  <tr key={a.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {a.customerName}
                        {a.city ? ` (${a.city})` : ""}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {a.leadId}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">
                      {a.serviceCode}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                      {a.channel}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          a.status === "SENT"
                            ? "bg-emerald-50 text-emerald-700"
                            : a.status === "FAILED"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      <p>{a.recipientEmail ?? "—"}</p>
                      {a.intendedRecipient &&
                        a.intendedRecipient !== a.recipientEmail && (
                          <p className="text-slate-400">
                            intended: {a.intendedRecipient}
                          </p>
                        )}
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3 font-mono text-[11px] text-slate-600">
                      {a.externalMessageId ?? "—"}
                    </td>
                    <td className="px-4 py-3 font-mono">{a.retryCount}</td>
                    <td className="max-w-[240px] px-4 py-3 text-[11px]">
                      {a.errorMessage ? (
                        <p className="text-red-700">{a.errorMessage}</p>
                      ) : (
                        <p className="text-slate-500">
                          {new Date(a.sentAt ?? a.lastAttemptAt).toLocaleString()}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payments & Events + Failed Notifications */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              Recent Webhook Events ({overview?.recentPaymentEvents.length ?? 0})
            </h2>
          </div>
          {overview && overview.recentPaymentEvents.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">
              No payment webhook events recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-2.5">Event ID</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview?.recentPaymentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                        {ev.eventId}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {ev.eventType}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            ev.processingStatus === "PROCESSED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {ev.processingStatus}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                        {ev.paymentReference}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">
              Failed Notification Logs (
              {overview?.failedNotificationLogs.length ?? 0})
            </h2>
          </div>
          {overview && overview.failedNotificationLogs.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500">
              No failed notifications recorded.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-2.5">Provider</th>
                    <th className="px-4 py-2.5">Lead</th>
                    <th className="px-4 py-2.5">Retries</th>
                    <th className="px-4 py-2.5">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview?.failedNotificationLogs.slice(0, 15).map((n) => (
                    <tr key={n.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">
                        {n.providerName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {n.customerName}
                      </td>
                      <td className="px-4 py-2.5 font-mono">{n.retryCount}</td>
                      <td className="max-w-[200px] truncate px-4 py-2.5 text-red-700">
                        {n.errorMessage}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
