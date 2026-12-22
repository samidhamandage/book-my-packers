import mongoose, { Schema, Document, Model, Types } from "mongoose";

export type AssignmentNotificationStatus = "PENDING" | "SENT" | "FAILED";

export interface ILeadAssignment extends Document {
  leadId: Types.ObjectId;
  providerId: Types.ObjectId;
  isMandatory: boolean;
  assignedAt: Date;
  notificationStatus: AssignmentNotificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const LeadAssignmentSchema = new Schema<ILeadAssignment>(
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
    isMandatory: {
      type: Boolean,
      default: false,
    },
    assignedAt: {
      type: Date,
      default: Date.now,
    },
    notificationStatus: {
      type: String,
      enum: ["PENDING", "SENT", "FAILED"],
      default: "PENDING",
      index: true,
    },
  },
  { timestamps: true }
);

// Prevent assigning the same lead to the same provider twice at DB level
LeadAssignmentSchema.index({ leadId: 1, providerId: 1 }, { unique: true });

// Query indexes for provider and dashboard lookups
LeadAssignmentSchema.index({ providerId: 1, assignedAt: -1 });
LeadAssignmentSchema.index({ leadId: 1 });
LeadAssignmentSchema.index({ assignedAt: -1 });

export const LeadAssignment: Model<ILeadAssignment> =
  mongoose.models.LeadAssignment ||
  mongoose.model<ILeadAssignment>("LeadAssignment", LeadAssignmentSchema);
