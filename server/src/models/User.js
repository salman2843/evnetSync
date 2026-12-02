import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { eventTypeIds } from '../config/eventTypeCatalog.js';
import { CURRENCIES } from '../utils/validation.js';

const plannerProfileSchema = new mongoose.Schema({
  eventTypeIds: { type: [{ type: String, enum: eventTypeIds }], default: [] },
  onboardingCompletedAt: { type: Date, default: null },
  timeZone: { type: String, trim: true, default: '' },
  currency: { type: String, trim: true, uppercase: true, default: '', enum: [...CURRENCIES, ''] }
}, { _id: false });

const businessLogoSchema = new mongoose.Schema({
  path: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true, min: 0 },
  uploadedAt: { type: Date, default: Date.now }
}, { _id: false });

// One external identity (for now only Google). The provider id is the stable
// subject Google sends back; the email is only used to link an existing account.
const oauthAccountSchema = new mongoose.Schema({
  provider: { type: String, required: true, enum: ['google'] },
  providerId: { type: String, required: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  linkedAt: { type: Date, default: Date.now }
}, { _id: false });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  // A Google-only account has no password until the planner sets one in
  // Settings, so the field is required only for password accounts.
  password: {
    type: String,
    required: function passwordRequired() { return !this.oauthAccounts?.length; },
    select: false
  },
  // True while the account can sign in with email + password. Kept as a stored
  // field because `password` is select:false and cannot be inspected by clients.
  hasPassword: { type: Boolean, default: true },
  oauthAccounts: { type: [oauthAccountSchema], default: [] },
  businessName: { type: String, trim: true, default: '' },
  businessLogo: { type: businessLogoSchema, default: null },
  plannerProfile: { type: plannerProfileSchema, default: () => ({}) },
  createdAt: { type: Date, default: Date.now },
  // Tokens issued before this moment stop working after a password change.
  passwordChangedAt: { type: Date, default: null }
});

// Supports the "find the linked account" lookup on every Google sign-in.
userSchema.index({ 'oauthAccounts.provider': 1, 'oauthAccounts.providerId': 1 });

userSchema.pre('save', async function hashPassword() {
  // OAuth-only accounts have no password to hash.
  if (!this.isModified('password') || !this.password) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function comparePassword(password) {
  // A Google-only account stores no hash, so any password attempt fails.
  if (!this.password) return Promise.resolve(false);
  return bcrypt.compare(password, this.password);
};

export default mongoose.model('User', userSchema);
