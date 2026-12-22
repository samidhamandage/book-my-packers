"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  ShieldAlert,
} from "lucide-react";

interface ServiceOption {
  id: string;
  name: string;
  code: "SERVICE_1" | "SERVICE_2" | "SERVICE_3";
  description: string;
}

interface AllocationResult {
  leadId: string;
  serviceCode: string;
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
  notificationSummary: {
    attempted: number;
    sent: number;
    failed: number;
    providerConfigured: boolean;
  } | null;
}

function normalizeClientMobile(input: string): string {
  const cleaned = input.replace(/[\s\-()]/g, "");
  if (cleaned.startsWith("+91") && cleaned.length === 13) return cleaned.slice(3);
  if (cleaned.startsWith("91") && cleaned.length === 12) return cleaned.slice(2);
  if (cleaned.startsWith("0") && cleaned.length === 11) return cleaned.slice(1);
  return cleaned;
}

const DEFAULT_FALLBACK_SERVICES: ServiceOption[] = [
  {
    id: "fallback-1",
    name: "Service 1",
    code: "SERVICE_1",
    description: "Home & Local Shifting",
  },
  {
    id: "fallback-2",
    name: "Service 2",
    code: "SERVICE_2",
    description: "Office & Commercial Relocation",
  },
  {
    id: "fallback-3",
    name: "Service 3",
    code: "SERVICE_3",
    description: "Intercity & Vehicle Transport",
  },
];

export function RequestServiceForm() {
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesError, setServicesError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [city, setCity] = useState("");
  const [serviceCode, setServiceCode] = useState<string>("");
  const [description, setDescription] = useState("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    message: string;
    allocation: AllocationResult;
    mobileNumber: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function loadServices() {
      try {
        const res = await fetch("/api/services", { cache: "no-store" });
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setServicesError(
            data.error ?? "Unable to load services from MongoDB."
          );
          setServices(DEFAULT_FALLBACK_SERVICES);
        } else if (Array.isArray(data.services) && data.services.length > 0) {
          setServices(data.services);
          setServiceCode(data.services[0].code);
          setServicesError(null);
        } else {
          setServicesError(
            "No services found in database. Run `npm run seed` to initialize Service 1, Service 2, and Service 3."
          );
          setServices(DEFAULT_FALLBACK_SERVICES);
        }
      } catch {
        if (!active) return;
        setServicesError("Network error while loading services.");
        setServices(DEFAULT_FALLBACK_SERVICES);
      } finally {
        if (active) setServicesLoading(false);
      }
    }
    loadServices();
    return () => {
      active = false;
    };
  }, []);

  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (customerName.trim().length < 2) {
      errors.customerName = "Customer name must be at least 2 characters.";
    }

    const normalized = normalizeClientMobile(mobileNumber.trim());
    if (!/^[6-9]\d{9}$/.test(normalized)) {
      errors.mobileNumber =
        "Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).";
    }

    if (city.trim().length < 2) {
      errors.city = "City name must be at least 2 characters.";
    }

    if (!serviceCode) {
      errors.serviceCode = "Please select a service type.";
    }

    if (description.trim().length < 10) {
      errors.description = "Requirement description must be at least 10 characters.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);
    setSubmittedResult(null);

    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          mobileNumber: mobileNumber.trim(),
          city: city.trim(),
          serviceCode,
          description: description.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data.fieldErrors && typeof data.fieldErrors === "object") {
          setFieldErrors(data.fieldErrors);
        }
        setSubmitError(
          data.error ?? "Failed to submit enquiry. Please try again."
        );
        return;
      }

      setSubmittedResult({
        message: data.message,
        allocation: data.allocation,
        mobileNumber: data.lead?.mobileNumber ?? normalizeClientMobile(mobileNumber),
      });

      // Reset form fields for the next enquiry
      setCustomerName("");
      setMobileNumber("");
      setCity("");
      setDescription("");
      setFieldErrors({});
    } catch {
      setSubmitError("Network error while submitting your enquiry.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {servicesError && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Database Notice</p>
            <p className="mt-0.5 text-amber-800">{servicesError}</p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="customerName"
              className="block text-sm font-semibold text-slate-800"
            >
              Customer Name <span className="text-red-500">*</span>
            </label>
            <input
              id="customerName"
              type="text"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                if (fieldErrors.customerName) {
                  setFieldErrors((prev) => ({ ...prev, customerName: "" }));
                }
              }}
              placeholder="e.g. Aarav Sharma"
              className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                fieldErrors.customerName
                  ? "border-red-400 bg-red-50/40"
                  : "border-slate-300 bg-white"
              }`}
            />
            {fieldErrors.customerName && (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                {fieldErrors.customerName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="mobileNumber"
              className="block text-sm font-semibold text-slate-800"
            >
              Mobile Number (India) <span className="text-red-500">*</span>
            </label>
            <input
              id="mobileNumber"
              type="tel"
              value={mobileNumber}
              onChange={(e) => {
                setMobileNumber(e.target.value);
                if (fieldErrors.mobileNumber) {
                  setFieldErrors((prev) => ({ ...prev, mobileNumber: "" }));
                }
              }}
              placeholder="e.g. 9876543210 or +91 9876543210"
              className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                fieldErrors.mobileNumber
                  ? "border-red-400 bg-red-50/40"
                  : "border-slate-300 bg-white"
              }`}
            />
            {fieldErrors.mobileNumber ? (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                {fieldErrors.mobileNumber}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                Same mobile + same service is rejected; different service is allowed.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="city"
              className="block text-sm font-semibold text-slate-800"
            >
              City <span className="text-red-500">*</span>
            </label>
            <input
              id="city"
              type="text"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                if (fieldErrors.city) {
                  setFieldErrors((prev) => ({ ...prev, city: "" }));
                }
              }}
              placeholder="e.g. Pune"
              className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                fieldErrors.city
                  ? "border-red-400 bg-red-50/40"
                  : "border-slate-300 bg-white"
              }`}
            />
            {fieldErrors.city && (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                {fieldErrors.city}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="serviceCode"
              className="block text-sm font-semibold text-slate-800"
            >
              Service Type <span className="text-red-500">*</span>
            </label>
            <select
              id="serviceCode"
              value={serviceCode}
              disabled={servicesLoading}
              onChange={(e) => {
                setServiceCode(e.target.value);
                if (fieldErrors.serviceCode) {
                  setFieldErrors((prev) => ({ ...prev, serviceCode: "" }));
                }
              }}
              className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 ${
                fieldErrors.serviceCode
                  ? "border-red-400 bg-red-50/40"
                  : "border-slate-300 bg-white"
              }`}
            >
              <option value="">
                {servicesLoading ? "Loading services..." : "Select a service"}
              </option>
              {services.map((svc) => (
                <option key={svc.code} value={svc.code}>
                  {svc.name} ({svc.code})
                </option>
              ))}
            </select>
            {fieldErrors.serviceCode && (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                {fieldErrors.serviceCode}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5">
          <label
            htmlFor="description"
            className="block text-sm font-semibold text-slate-800"
          >
            Requirement Description <span className="text-red-500">*</span>
          </label>
          <textarea
            id="description"
            rows={4}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (fieldErrors.description) {
                setFieldErrors((prev) => ({ ...prev, description: "" }));
              }
            }}
            placeholder="Describe what you need shifted, pickup/drop locality, preferred date, and approximate inventory..."
            className={`mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
              fieldErrors.description
                ? "border-red-400 bg-red-50/40"
                : "border-slate-300 bg-white"
            }`}
          />
          <div className="mt-1 flex items-center justify-between gap-2">
            {fieldErrors.description ? (
              <p className="text-xs font-medium text-red-600">
                {fieldErrors.description}
              </p>
            ) : (
              <p className="text-xs text-slate-500">Minimum 10 characters.</p>
            )}
            <span className="text-xs text-slate-400">
              {description.trim().length}/1000
            </span>
          </div>
        </div>

        {submitError && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
          <p className="text-xs text-slate-500">
            Submissions are validated server-side and immediately routed via MongoDB transactions.
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Submitting &amp; Distributing...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Submit Enquiry
              </>
            )}
          </button>
        </div>
      </form>

      {submittedResult && (
        <div
          className={`rounded-2xl border p-6 shadow-sm ${
            submittedResult.allocation.status === "ALLOCATED"
              ? "border-emerald-200 bg-emerald-50/70"
              : "border-amber-200 bg-amber-50/70"
          }`}
        >
          <div className="flex items-start gap-3">
            {submittedResult.allocation.status === "ALLOCATED" ? (
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            ) : (
              <Clock className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
            )}
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-slate-900">
                {submittedResult.allocation.status === "ALLOCATED"
                  ? "Lead Allocated Successfully"
                  : "Lead Saved in Pending Allocation"}
              </h3>
              <p className="mt-1 text-sm text-slate-700">
                {submittedResult.message}
              </p>

              <div className="mt-3 text-xs text-slate-600">
                <span className="font-semibold">Lead ID:</span>{" "}
                <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono">
                  {submittedResult.allocation.leadId}
                </code>{" "}
                &bull; <span className="font-semibold">Mobile:</span>{" "}
                {submittedResult.mobileNumber} &bull;{" "}
                <span className="font-semibold">Service:</span>{" "}
                {submittedResult.allocation.serviceCode}
              </div>

              {submittedResult.allocation.assignedProviders.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Assigned Providers (Exact 3)
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {submittedResult.allocation.assignedProviders.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-lg border border-emerald-200 bg-white px-3.5 py-2.5 text-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {p.name}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              p.isMandatory
                                ? "bg-blue-100 text-blue-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {p.isMandatory ? "Mandatory" : "Rotating"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Quota used: {p.monthlyLeadsReceived}/{p.monthlyQuota}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {submittedResult.allocation.notificationSummary &&
                !submittedResult.allocation.notificationSummary.providerConfigured && (
                  <p className="mt-3 rounded-lg border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-600">
                    Notification note: No external email/notification provider is
                    configured (<code>RESEND_API_KEY</code> and{" "}
                    <code>NOTIFICATION_WEBHOOK_URL</code> unset), so notification
                    logs were honestly recorded as <strong>FAILED</strong> and can
                    be retried later without affecting assignments.
                  </p>
                )}

              <div className="mt-4">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800"
                >
                  View live update on Provider Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
