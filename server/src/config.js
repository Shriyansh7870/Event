import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const int = (v, d) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : d;
};

export const config = {
  port: int(process.env.PORT, 4000),
  mongoUri: (process.env.MONGODB_URI || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || '').trim(),
  adminUsername: (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  // Fixed on purpose: an old EVENT_NAME left on a host must not put the wrong name on passes.
  eventName: 'HMSI Foundation Day 2026',
  corsOrigin: (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: (process.env.TRUST_PROXY || '').trim(),
  seedDemo: int(process.env.SEED_DEMO, 0),
  // Transport routes for the registration form's dropdown (comma-separated).
  transportRoutes: (process.env.TRANSPORT_ROUTES || 'Attibele,Banashankari,Bangarpet,Betamangala,Bhattarahalli,Byrkur,Chinthamani,Hosakote-Local Stops,Hoskote Nandashree,Hoskote Nisarga,Hoskote Police Station,Hosur,KGF (BEML Nagar),Kolar-Local Stops,Kolar New Busstop,Kolar Old Bus stop,KR Puram,Marathalli,Malur-Whitegarden,Masthi,Mulbagal,Shankar mutta,Srinivasapura,Talagunda,Vemgal,Vijayapura,Whitefield,Yelahanka,Majestic-Metro Station,Kengeri').split(',').map((s) => s.trim()).filter(Boolean),
  // Registration form: designation dropdown (comma-separated) and support contacts ("Name|phone" pairs, comma-separated).
  designations: (process.env.DESIGNATIONS || 'Associate,Technician,Senior Technician,Supervisor,Engineer,Senior Engineer,Executive,Senior Executive,Assistant Manager,Manager,Senior Manager,Other').split(',').map((s) => s.trim()).filter(Boolean),
  coordinators: (process.env.COORDINATORS || 'Pooja H K San|9980054993,Monisha San|9217087457,Sourav San|8958613327').split(',').map((s) => s.split('|').map((x) => x.trim())).filter(([n, p]) => n && p).map(([name, phone]) => ({ name, phone })),
  // New registrations are closed unless REGISTRATION_OPEN=true. Existing passes, lookups and admin tools keep working.
  registrationOpen: /^(1|true|yes)$/i.test((process.env.REGISTRATION_OPEN || '').trim()),
  publicAppUrl: (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, ''),
  whatsapp: {
    token: (process.env.WHATSAPP_TOKEN || '').trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    template: (process.env.WHATSAPP_TEMPLATE || '').trim(),
    // Optional template for cancellation notices. Body params: name, event, pass code, reason.
    cancelTemplate: (process.env.WHATSAPP_CANCEL_TEMPLATE || '').trim(),
    templateLang: (process.env.WHATSAPP_TEMPLATE_LANG || 'en').trim(),
    apiVersion: (process.env.WHATSAPP_API_VERSION || 'v23.0').trim(),
    countryCode: (process.env.WHATSAPP_COUNTRY_CODE || '91').replace(/\D/g, ''),
  },
  // Deployed functions (Netlify runs on AWS Lambda) are always production, even if NODE_ENV was not set.
  isProduction: process.env.NODE_ENV === 'production' || !!process.env.AWS_LAMBDA_FUNCTION_NAME,
};
