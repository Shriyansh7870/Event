import mongoose from 'mongoose';

const staffSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, trim: true, default: '' },
    role: { type: String, enum: ['admin', 'verifier'], default: 'verifier' },
    // Staff created with a mobile number sign in with it (it is also their username). Older accounts have none.
    phone: { type: String, default: null },
    // Deleted accounts are kept switched off, so tokens already issued to them stop working at once.
    disabled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Staff = mongoose.model('Staff', staffSchema);
