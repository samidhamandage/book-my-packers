import mongoose, { Schema, Document, Model } from "mongoose";

export interface IAllocationState extends Document {
  key: string;
  cursor: number;
  lastAssignedProviderNumbers: number[];
  totalAllocations: number;
  lastAllocatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AllocationStateSchema = new Schema<IAllocationState>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    cursor: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    lastAssignedProviderNumbers: {
      type: [Number],
      default: [],
    },
    totalAllocations: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastAllocatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

export const AllocationState: Model<IAllocationState> =
  mongoose.models.AllocationState ||
  mongoose.model<IAllocationState>("AllocationState", AllocationStateSchema);
