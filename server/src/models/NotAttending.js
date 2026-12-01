import mongoose from 'mongoose';

// Associates who answered "No" to attending. Kept apart from passes: they get no QR and never reach the gate.
const notAttendingSchema = new mongoose.Schema(
  {
    employeeCode: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true },
    designation: String,
    consentAt: Date,
  },
  { timestamps: true, autoIndex: false }
);
notAttendingSchema.index({ createdAt: -1 });

export const NotAttending = mongoose.model('NotAttending', notAttendingSchema);
