import { z } from "zod";
import { SERVICE_CODES } from "@/lib/constants";

export function normalizeIndianMobile(input: string): string {
  const cleaned = input.replace(/[\s\-()]/g, "");
  if (cleaned.startsWith("+91") && cleaned.length === 13) {
    return cleaned.slice(3);
  }
  if (cleaned.startsWith("91") && cleaned.length === 12) {
    return cleaned.slice(2);
  }
  if (cleaned.startsWith("0") && cleaned.length === 11) {
    return cleaned.slice(1);
  }
  return cleaned;
}

export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const createLeadSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters.")
    .max(100, "Customer name cannot exceed 100 characters."),
  mobileNumber: z
    .string()
    .trim()
    .transform(normalizeIndianMobile)
    .refine(
      (val) => INDIAN_MOBILE_REGEX.test(val),
      "Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9)."
    ),
  city: z
    .string()
    .trim()
    .min(2, "City name must be at least 2 characters.")
    .max(80, "City name cannot exceed 80 characters."),
  serviceCode: z.enum(SERVICE_CODES, {
    message: "Please select a valid service type (Service 1, Service 2, or Service 3).",
  }),
  description: z
    .string()
    .trim()
    .min(10, "Requirement description must be at least 10 characters.")
    .max(1000, "Requirement description cannot exceed 1000 characters."),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const subscribeSchema = z
  .object({
    providerId: z.string().trim().min(1).optional(),
    providerNumber: z.number().int().min(1).max(8).optional(),
    amount: z.number().int().positive().max(100000).optional(),
  })
  .refine((data) => Boolean(data.providerId || data.providerNumber), {
    message: "Either providerId or providerNumber is required.",
  });

export const paymentWebhookSchema = z.object({
  eventId: z.string().trim().min(3, "eventId is required.").max(120),
  eventType: z.enum(["payment.succeeded", "payment.failed"]),
  paymentReference: z.string().trim().min(3, "paymentReference is required.").max(120),
  amount: z.number().positive().optional(),
  currency: z.string().trim().min(3).max(6).optional(),
  failureReason: z.string().trim().max(300).optional(),
});

export type PaymentWebhookPayload = z.infer<typeof paymentWebhookSchema>;

export const toggleProviderSchema = z.object({
  providerNumber: z.number().int().min(1).max(8),
  active: z.boolean(),
});

export const updateProviderQuotaSchema = z.object({
  providerNumber: z.number().int().min(1).max(8),
  monthlyLeadsReceived: z.number().int().min(0).max(100).optional(),
  monthlyQuota: z.number().int().min(1).max(100).optional(),
  active: z.boolean().optional(),
});

export const generateLeadsSchema = z.object({
  count: z.number().int().min(1).max(25),
  serviceCode: z.enum(SERVICE_CODES).optional(),
  concurrent: z.boolean().optional().default(true),
});

export const simulatePaymentSchema = z.object({
  providerNumber: z.number().int().min(1).max(8),
  outcome: z.enum(["success", "failed", "duplicate", "invalid_signature"]),
  paymentReference: z.string().trim().optional(),
  eventId: z.string().trim().optional(),
});
