import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type PaymentEventProcessingStatus = "PROCESSED" | "IGNORED" | "FAILED";

export interface IPaymentEvent extends Document {
  eventId: string;
  paymentId: Types.ObjectId;
  eventType: string;
  processingStatus: PaymentEventProcessingStatus;
  signatureValid: boolean;
  payloadHash: string | null;
  errorMessage: string | null;
  createdAt: Date;
}

const PaymentEventSchema = new Schema<IPaymentEvent>(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
    },
    processingStatus: {
      type: String,
      enum: ["PROCESSED", "IGNORED", "FAILED"],
      required: true,
    },
    signatureValid: {
      type: Boolean,
      required: true,
      default: true,
    },
    payloadHash: {
      type: String,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

PaymentEventSchema.index({ paymentId: 1, createdAt: -1 });
PaymentEventSchema.index({ processingStatus: 1, createdAt: -1 });

export const PaymentEvent: Model<IPaymentEvent> =
  mongoose.models.PaymentEvent ||
  mongoose.model<IPaymentEvent>("PaymentEvent", PaymentEventSchema);
