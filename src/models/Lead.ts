import mongoose, { Schema, Document, Model } from "mongoose";
import { SERVICE_CODES, ServiceCode } from "@/lib/constants";

export type AllocationStatus = "PENDING" | "ALLOCATED";

export interface ILead extends Document {
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: ServiceCode;
  description: string;
  allocationStatus: AllocationStatus;
  pendingReason: string | null;
  allocatedAt: Date | null;
  allocationAttempts: number;
  createdAt: Date;
  updatedAt: Date;
}

const LeadSchema = new Schema<ILead>(
  {
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    mobileNumber: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    serviceCode: {
      type: String,
      required: true,
      enum: SERVICE_CODES,
      uppercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    allocationStatus: {
      type: String,
      enum: ["PENDING", "ALLOCATED"],
      default: "PENDING",
      index: true,
    },
    pendingReason: {
      type: String,
      default: null,
    },
    allocatedAt: {
      type: Date,
      default: null,
    },
    allocationAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

// Prevent duplicate enquiries for the same mobile number + service type at DB level
LeadSchema.index({ mobileNumber: 1, serviceCode: 1 }, { unique: true });

// Indexes for dashboard queries, filtering, and sorting
LeadSchema.index({ allocationStatus: 1, createdAt: -1 });
LeadSchema.index({ serviceCode: 1, createdAt: -1 });
LeadSchema.index({ createdAt: -1 });

export const Lead: Model<ILead> =
  mongoose.models.Lead || mongoose.model<ILead>("Lead", LeadSchema);
