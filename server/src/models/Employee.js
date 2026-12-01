import mongoose from 'mongoose';

// Company employee master list. Only people on this list can register for the event.
const employeeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    designation: { type: String, trim: true, default: '' },
  },
  { timestamps: true, autoIndex: false }
);
employeeSchema.index({ name: 1 });
employeeSchema.index({ designation: 1 });

export const Employee = mongoose.model('Employee', employeeSchema);
