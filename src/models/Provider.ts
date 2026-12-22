import mongoose, { Schema, Document, Model } from "mongoose";
import { DEFAULT_MONTHLY_QUOTA, SERVICE_CODES, ServiceCode } from "@/lib/constants";
import { getCurrentQuotaMonth } from "@/lib/db";

export type SubscriptionStatus = "ACTIVE" | "INACTIVE" | "EXPIRED" | "PENDING";

export interface IProvider extends Document {
  name: string;
  providerNumber: number;
  email: string;
  servicesOffered: ServiceCode[];
  active: boolean;
  monthlyQuota: number;
  monthlyLeadsReceived: number;
  currentQuotaMonth: string;
  subscriptionStatus: SubscriptionStatus;
  createdAt: Date;
  updatedAt: Date;
}

const ProviderSchema = new Schema<IProvider>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    providerNumber: {
      type: Number,
      required: true,
      unique: true,
      min: 1,
      max: 100,
    },
    email: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    servicesOffered: {
      type: [String],
      required: true,
      enum: SERVICE_CODES,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    monthlyQuota: {
      type: Number,
      default: DEFAULT_MONTHLY_QUOTA,
      min: 0,
    },
    monthlyLeadsReceived: {
      type: Number,
      default: 0,
      min: 0,
    },
    currentQuotaMonth: {
      type: String,
      required: true,
      default: () => getCurrentQuotaMonth(),
    },
    subscriptionStatus: {
      type: String,
      enum: ["ACTIVE", "INACTIVE", "EXPIRED", "PENDING"],
      default: "ACTIVE",
      index: true,
    },
  },
  { timestamps: true }
);

ProviderSchema.index({ active: 1, servicesOffered: 1, providerNumber: 1 });

export const Provider: Model<IProvider> =
  mongoose.models.Provider || mongoose.model<IProvider>("Provider", ProviderSchema);
