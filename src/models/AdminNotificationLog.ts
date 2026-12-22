import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type AdminNotificationStatus = "PENDING" | "SENDING" | "SENT" | "FAILED";

export interface IAdminNotificationLog extends Document {
  leadId: Types.ObjectId;
  channel: string;
  intendedRecipient: string | null;
  recipientEmail: string | null;
  externalMessageId: string | null;
  status: AdminNotificationStatus;
  errorMessage: string | null;
  retryCount: number;
  lastAttemptAt: Date;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AdminNotificationLogSchema = new Schema<IAdminNotificationLog>(
  {
    leadId: {
      type: Schema.Types.ObjectId,
      ref: "Lead",
      required: true,
      unique: true,
    },
    channel: {
      type: String,
      default: "EMAIL",
      trim: true,
    },
    intendedRecipient: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    recipientEmail: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
    },
    externalMessageId: {
      type: String,
      default: null,
      trim: true,
    },
    status: {
      type: String,
      enum: ["PENDING", "SENDING", "SENT", "FAILED"],
      default: "PENDING",
      index: true,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    retryCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastAttemptAt: {
      type: Date,
      default: Date.now,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Note: leadId already has unique: true above (single admin summary per lead)
AdminNotificationLogSchema.index({ status: 1, updatedAt: -1 });
AdminNotificationLogSchema.index({ createdAt: -1 });

export const AdminNotificationLog: Model<IAdminNotificationLog> =
  mongoose.models.AdminNotificationLog ||
  mongoose.model<IAdminNotificationLog>(
    "AdminNotificationLog",
    AdminNotificationLogSchema
  );
