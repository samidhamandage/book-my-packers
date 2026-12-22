import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type NotificationStatus = "PENDING" | "SENT" | "FAILED";

export interface INotificationLog extends Document {
  leadId: Types.ObjectId;
  providerId: Types.ObjectId;
  assignmentId: Types.ObjectId | null;
  channel: string;
  recipientEmail: string | null;
  externalMessageId: string | null;
  status: NotificationStatus;
  errorMessage: string | null;
  retryCount: number;
  lastAttemptAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationLogSchema = new Schema<INotificationLog>(
  {
    leadId: {
      type: Schema.Types.ObjectId,
      ref: "Lead",
      required: true,
    },
    providerId: {
      type: Schema.Types.ObjectId,
      ref: "Provider",
      required: true,
    },
    assignmentId: {
      type: Schema.Types.ObjectId,
      ref: "LeadAssignment",
      default: null,
    },
    channel: {
      type: String,
      default: "EMAIL",
      trim: true,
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
      enum: ["PENDING", "SENT", "FAILED"],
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
  },
  { timestamps: true }
);

NotificationLogSchema.index({ leadId: 1, providerId: 1 }, { unique: true });
NotificationLogSchema.index({ status: 1, updatedAt: -1 });

export const NotificationLog: Model<INotificationLog> =
  mongoose.models.NotificationLog ||
  mongoose.model<INotificationLog>("NotificationLog", NotificationLogSchema);
