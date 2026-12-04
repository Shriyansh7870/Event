import mongoose from 'mongoose';

// Extra details collected for each family member on the employee form.
const MEMBER_EXTRA = {
  gender: { type: String, enum: ['male', 'female', 'other'] },
  age: { type: Number, min: 0, max: 120 },
  food: { type: String, enum: ['veg', 'nonveg'] },
  photo: String,
};

const userSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
    phone: { type: String, required: [function () { return !this.primaryId; }, 'Phone is required'], unique: true, sparse: true, match: /^\d{10,15}$/ },
    organization: { type: String, trim: true, maxlength: 100, default: '' },
    adults: { type: [{ _id: false, name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 }, relationship: { type: String, required: true, enum: ['spouse', 'wife', 'husband', 'mother', 'father', 'uncle', 'aunt', 'brother', 'sister', 'grandparent', 'other'] }, ...MEMBER_EXTRA }], default: [], validate: [(v) => v.length <= 5, 'Maximum 5 adults'] },
    kids: { type: [{ _id: false, name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 }, ...MEMBER_EXTRA }], default: [], validate: [(v) => v.length <= 5, 'Maximum 5 kids'] },
    // Associate registration form (self-registrations from the employee form; older/bulk records may not have these).
    employeeCode: { type: String, unique: true, sparse: true, trim: true, uppercase: true },
    designation: { type: String, trim: true },
    consentAt: Date, // declaration & consent accepted
    foodPreference: { type: String, enum: ['veg', 'nonveg'] },
    gender: { type: String, enum: ['male', 'female', 'other'] }, // guests: from the family member's entry
    age: Number, // guests
    transport: { type: { _id: false, required: Boolean, route: String, landmark: String }, default: null },
    notes: { type: String, maxlength: 300 }, // accessibility needs / food allergies
    photo: { type: String, default: null },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
    source: { type: String, enum: ['self', 'bulk'], default: 'self' },
    // Guests only: link to the main registrant. Guests have no phone or email of their own.
    primaryId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    primaryName: String,
    relation: String,
    memberKey: String, // a0..a4 / k0..k4
    familyReady: Boolean, // main registrant: guest passes have been created
    cancellation: { type: { _id: false, viaPrimary: Boolean, reason: String, at: Date, by: String }, default: null },
    // Self-registrations wait for staff approval. null = approved (registrations from before approvals, bulk uploads).
    approval: { type: { _id: false, status: { type: String, enum: ['pending', 'approved', 'rejected'] }, note: String, at: Date, by: String }, default: null },
    // Last time the pass went out on WhatsApp: by the API, or marked by staff who sent it from their own WhatsApp.
    // count = how many times it was sent; prev = the record before the last send, so a mistaken mark can be undone.
    whatsapp: {
      type: { _id: false, sentAt: Date, sentBy: String, messageId: String, mode: String, count: Number, prev: { type: Object, default: undefined } },
      default: null,
    },
    batchId: { type: String, default: null, index: true },
  },
  { timestamps: true, autoIndex: false }
);

userSchema.index({ createdAt: -1 });
userSchema.index({ primaryId: 1, memberKey: 1 }, { unique: true, partialFilterExpression: { memberKey: { $type: 'string' } } });
// Case-insensitive A–Z listing. Queries must use the same collation; the index avoids sorting documents with photos in memory.
userSchema.index({ 'approval.status': 1 });
export const NAME_COLLATION = { locale: 'en', strength: 2 };
userSchema.index({ fullName: 1, _id: 1 }, { collation: NAME_COLLATION });

export const User = mongoose.model('User', userSchema);
