import { HttpError } from './errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_PHOTO_CHARS = 280_000; // ~200KB of binary once base64-encoded

export const normalizeEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
export const normalizePhone = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\D/g, '') : '');

export function validateRegistration(body = {}, { requireEmail = false } = {}) {
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim().replace(/\s+/g, ' ') : '';
  if (fullName.length < 2 || fullName.length > 80) throw new HttpError(400, 'Full name must be 2–80 characters', 'fullName');

  const email = normalizeEmail(body.email);
  if ((requireEmail && !email) || (email && (email.length > 254 || !EMAIL_RE.test(email)))) throw new HttpError(400, 'Enter a valid email address', 'email');

  const phone = normalizePhone(body.phone);
  if (phone.length < 10 || phone.length > 15) throw new HttpError(400, 'Phone must have 10–15 digits', 'phone');

  let organization = '';
  if (body.organization != null) {
    if (typeof body.organization !== 'string') throw new HttpError(400, 'Organization must be text', 'organization');
    organization = body.organization.trim();
    if (organization.length > 100) throw new HttpError(400, 'Organization must be at most 100 characters', 'organization');
  }

  let photo = null;
  if (body.photo != null && body.photo !== '') {
    if (typeof body.photo !== 'string' || !PHOTO_RE.test(body.photo)) {
      throw new HttpError(400, 'Photo must be a JPEG, PNG or WebP image', 'photo');
    }
    if (body.photo.length > MAX_PHOTO_CHARS) throw new HttpError(400, 'Photo is too large (max ~200KB)', 'photo');
    photo = body.photo;
  }

  const relationships = ['wife', 'husband', 'mother', 'father', 'uncle', 'aunt', 'brother', 'sister', 'grandparent', 'other'];
  const family = {};
  for (const field of ['adults', 'kids']) {
    const members = body[field] ?? [];
    if (!Array.isArray(members) || members.length > 5) throw new HttpError(400, `You can add up to 5 ${field}`, field);
    family[field] = members.map((member) => {
      const name = typeof member?.name === 'string' ? member.name.trim().replace(/\s+/g, ' ') : '';
      if (name.length < 2 || name.length > 80) throw new HttpError(400, 'Each family member needs a name of 2–80 characters', field);
      if (field === 'adults' && !relationships.includes(member.relationship)) throw new HttpError(400, 'Select a relationship for each adult', field);
      return { name, ...(field === 'adults' ? { relationship: member.relationship } : {}) };
    });
  }
  return { fullName, ...(email ? { email } : {}), phone, organization, photo, ...family };
}

const text = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const yesNo = (v, field, label) => {
  if (v === true || v === 'yes') return true;
  if (v === false || v === 'no') return false;
  throw new HttpError(400, `Select Yes or No for “${label}”`, field);
};
const food = (v, field) => {
  if (v === 'veg' || v === 'nonveg') return v;
  throw new HttpError(400, 'Select a food preference', field);
};
function photoOf(v, field, required, label) {
  if (v == null || v === '') {
    if (required) throw new HttpError(400, `Add a photo for ${label}`, field);
    return null;
  }
  if (typeof v !== 'string' || !PHOTO_RE.test(v)) throw new HttpError(400, 'Photo must be a JPG, PNG or WebP image', field);
  if (v.length > MAX_PHOTO_CHARS) throw new HttpError(400, 'Photo is too large', field);
  return v;
}
export const FAMILY_RELATIONS = ['spouse', 'father', 'mother', 'child'];
export const MAX_FAMILY = 5;

/**
 * Associate (employee) registration form.
 * Returns { attending: false, employeeCode, fullName, phone } or the full attending registration.
 */
export const EMPLOYEE_CODE_RE = /^\d{3,15}$/; // numbers only

export function validateEmployeeRegistration(body = {}, { routes = [], designations = [] } = {}) {
  const employeeCode = text(body.employeeCode).toUpperCase();
  if (!EMPLOYEE_CODE_RE.test(employeeCode)) throw new HttpError(400, 'Employee ID must be numbers only (3–15 digits)', 'employeeCode');
  const designation = text(body.designation);
  if (!designation || (designations.length && !designations.includes(designation))) throw new HttpError(400, 'Select your designation', 'designation');
  const fullName = text(body.fullName);
  if (fullName.length < 2 || fullName.length > 80) throw new HttpError(400, 'Name must be 2–80 characters', 'fullName');
  const phone = normalizePhone(body.phone);
  if (phone.length < 10 || phone.length > 15) throw new HttpError(400, 'Enter a valid WhatsApp number (10–15 digits)', 'phone');
  const attending = yesNo(body.attending, 'attending', 'Are you willing to attend?');
  if (body.consent !== true) throw new HttpError(400, 'Please accept the declaration and consent', 'consent');
  const consentAt = new Date();
  if (!attending) return { attending, employeeCode, designation, fullName, phone, consentAt };

  const foodPreference = food(body.foodPreference, 'foodPreference');
  const photo = photoOf(body.photo, 'photo', true, 'yourself');
  const withFamily = yesNo(body.withFamily, 'withFamily', 'Are you coming with your family?');

  const adults = [];
  const kids = [];
  if (withFamily) {
    const members = Array.isArray(body.family) ? body.family : [];
    if (!members.length) throw new HttpError(400, 'Add at least one family member, or choose “No”', 'family');
    if (members.length > MAX_FAMILY) throw new HttpError(400, `You can add up to ${MAX_FAMILY} family members`, 'family');
    members.forEach((m, i) => {
      const label = `family member ${i + 1}`;
      const relation = m?.relation;
      if (!FAMILY_RELATIONS.includes(relation)) throw new HttpError(400, `Select the relationship of ${label}`, 'family');
      if (relation !== 'child' && members.filter((x) => x?.relation === relation).length > 1) throw new HttpError(400, `Only one ${relation} can be added`, 'family');
      if (relation === 'child' && members.filter((x) => x?.relation === 'child').length > 2) throw new HttpError(400, 'Only 2 children (Child-1 and Child-2) can be added', 'family');
      const name = text(m.name);
      if (name.length < 2 || name.length > 80) throw new HttpError(400, `Enter a name for ${label}`, 'family');
      const age = Number(m.age);
      if (!Number.isInteger(age) || age < 0 || age > 120) throw new HttpError(400, `Enter the age of ${label}`, 'family');
      let gender;
      if (m.gender != null && m.gender !== '') gender = m.gender;
      if (relation === 'child' && !gender) throw new HttpError(400, `Select the gender of ${label}`, 'family');
      if (gender && !['male', 'female', 'other'].includes(gender)) throw new HttpError(400, `Select the gender of ${label}`, 'family');
      const member = { name, age, food: food(m.food, 'family'), photo: photoOf(m.photo, 'family', true, label), ...(gender ? { gender } : {}) };
      if (relation === 'child') kids.push(member);
      else adults.push({ ...member, relationship: relation === 'spouse' ? 'spouse' : relation });
    });
  }

  const transportRequired = yesNo(body.transportRequired, 'transportRequired', 'Transport required?');
  let transport = { required: false };
  if (transportRequired) {
    const route = text(body.route);
    if (!route || (routes.length && !routes.includes(route))) throw new HttpError(400, 'Select a route', 'route');
    const landmark = text(body.landmark);
    if (landmark.length < 2 || landmark.length > 120) throw new HttpError(400, 'Enter a nearby landmark for pickup', 'landmark');
    transport = { required: true, route, landmark };
  }
  const notes = text(body.notes);
  if (notes.length > 300) throw new HttpError(400, 'Keep this under 300 characters', 'notes');

  return { attending, employeeCode, designation, consentAt, fullName, phone, foodPreference, photo, adults, kids, transport, ...(notes ? { notes } : {}) };
}

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
