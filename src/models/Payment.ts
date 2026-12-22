import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { DEFAULT_SUBSCRIPTION_AMOUNT_INR } from "@/lib/constants";

export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED";

export interface IPayment extends Document {
  providerId: Types.ObjectId;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentReference: string;
  planName: string;
  failureReason: string | null;
  activatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    providerId: {
      type: Schema.Types.ObjectId,
      ref: "Provider",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      default: DEFAULT_SUBSCRIPTION_AMOUNT_INR,
      min: 1,
    },
    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "SUCCEEDED", "FAILED"],
      default: "PENDING",
      index: true,
    },
    paymentReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    planName: {
      type: String,
      default: "Monthly Lead Quota Plan (10 Leads)",
      trim: true,
    },
    failureReason: {
      type: String,
      default: null,
    },
    activatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

PaymentSchema.index({ providerId: 1, createdAt: -1 });
PaymentSchema.index({ status: 1, createdAt: -1 });

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>("Payment", PaymentSchema);
