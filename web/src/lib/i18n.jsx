// Site language: English or Kannada, chosen from the header switch and remembered on this device.
// t('English text') returns the Kannada translation when Kannada is selected (falls back to English).
/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const KEY = 'qrp.lang';
const LangContext = createContext({ lang: 'en', setLang: () => {}, t: (s) => s });

export const KN = {
  // header / footer / common
  Home: 'ಮುಖಪುಟ',
  'How it works': 'ಇದು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ',
  'Find my pass': 'ನನ್ನ ಪಾಸ್ ಹುಡುಕಿ',
  'My pass': 'ನನ್ನ ಪಾಸ್',
  Login: 'ಲಾಗಿನ್',
  Register: 'ನೋಂದಾಯಿಸಿ',
  Dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
  Verifier: 'ಪರಿಶೀಲಕ',
  Optional: 'ಐಚ್ಛಿಕ',
  'Service provider': 'ಸೇವಾ ಪೂರೈಕೆದಾರ',
  "You're offline": 'ನೀವು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಿ',

  // landing
  'Secure, signed entry passes': 'ಸುರಕ್ಷಿತ, ಸಹಿ ಮಾಡಿದ ಪ್ರವೇಶ ಪಾಸ್‌ಗಳು',
  'Join us on Sunday, 13th Dec-2026 at HMSI 3F Sports Ground, Narasapura. Register yourself and up to 5 family members, and keep your QR passes ready for entry.':
    '13 ಡಿಸೆಂಬರ್ 2026, ಭಾನುವಾರ HMSI 3F ಕ್ರೀಡಾಂಗಣ, ನರಸಾಪುರದಲ್ಲಿ ನಮ್ಮೊಂದಿಗೆ ಸೇರಿ. ನಿಮ್ಮನ್ನು ಮತ್ತು 5 ಕುಟುಂಬ ಸದಸ್ಯರವರೆಗೆ ನೋಂದಾಯಿಸಿ, ಪ್ರವೇಶಕ್ಕಾಗಿ ನಿಮ್ಮ QR ಪಾಸ್‌ಗಳನ್ನು ಸಿದ್ಧವಾಗಿಡಿ.',
  'Register now': 'ಈಗ ನೋಂದಾಯಿಸಿ',
  'Open my pass': 'ನನ್ನ ಪಾಸ್ ತೆರೆಯಿರಿ',
  Open: 'ತೆರೆಯಿರಿ',
  'Register someone else': 'ಬೇರೆಯವರನ್ನು ನೋಂದಾಯಿಸಿ',
  'Already registered? Find my pass': 'ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಿದ್ದೀರಾ? ನನ್ನ ಪಾಸ್ ಹುಡುಕಿ',
  'Works offline at entry': 'ಪ್ರವೇಶದಲ್ಲಿ ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದೆಯೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ',
  'Tamper-proof QR': 'ಸುರಕ್ಷಿತ QR',
  'Three steps to the door': 'ಪ್ರವೇಶಕ್ಕೆ ಮೂರು ಹಂತಗಳು',
  'Fill a short form with your name, mobile and family details. Takes under a minute.': 'ನಿಮ್ಮ ಹೆಸರು, ಮೊಬೈಲ್ ಮತ್ತು ಕುಟುಂಬದ ವಿವರಗಳೊಂದಿಗೆ ಚಿಕ್ಕ ಫಾರ್ಮ್ ಭರ್ತಿ ಮಾಡಿ.',
  'Get your QR': 'ನಿಮ್ಮ QR ಪಡೆಯಿರಿ',
  'Your personal pass appears instantly and is saved on this device.': 'ಅನುಮೋದನೆಯ ನಂತರ ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ಪಾಸ್ ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಯುತ್ತದೆ.',
  'Show it at entry': 'ಪ್ರವೇಶದಲ್ಲಿ ತೋರಿಸಿ',
  'Staff scan your QR at the gate — it works even without internet.': 'ಸಿಬ್ಬಂದಿ ಗೇಟ್‌ನಲ್ಲಿ ನಿಮ್ಮ QR ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಾರೆ — ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದೆಯೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
  STEP: 'ಹಂತ',
  'Ready when you are': 'ನೀವು ಸಿದ್ಧವಾದಾಗ',
  'Get your pass now and skip the line on event day.': 'ಈಗಲೇ ಪಾಸ್ ಪಡೆಯಿರಿ, ಕಾರ್ಯಕ್ರಮದ ದಿನ ಸರತಿ ಸಾಲು ತಪ್ಪಿಸಿ.',
  'Your pass is ready': 'ನಿಮ್ಮ ಪಾಸ್ ಸಿದ್ಧವಾಗಿದೆ',
  'Entry pass': 'ಪ್ರವೇಶ ಪಾಸ್',
  'Your name here': 'ನಿಮ್ಮ ಹೆಸರು',
  Valid: 'ಮಾನ್ಯ',

  // find pass
  'Load your QR pass': 'ನಿಮ್ಮ QR ಪಾಸ್ ಪಡೆಯಿರಿ',
  'Enter the full name and mobile number you registered with. Both need to match.': 'ನೋಂದಣಿ ಸಮಯದಲ್ಲಿ ನೀಡಿದ ಪೂರ್ಣ ಹೆಸರು ಮತ್ತು ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ. ಎರಡೂ ಹೊಂದಿಕೆಯಾಗಬೇಕು.',
  'Full name': 'ಪೂರ್ಣ ಹೆಸರು',
  'Mobile number': 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
  'Searching…': 'ಹುಡುಕಲಾಗುತ್ತಿದೆ…',
  'No registration matches those details': 'ಈ ವಿವರಗಳಿಗೆ ಯಾವುದೇ ನೋಂದಣಿ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ',
  "Couldn't look up your pass": 'ನಿಮ್ಮ ಪಾಸ್ ಹುಡುಕಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ',
  'Your pass will be saved on this device for offline use.': 'ಆಫ್‌ಲೈನ್ ಬಳಕೆಗಾಗಿ ನಿಮ್ಮ ಪಾಸ್ ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಯುತ್ತದೆ.',
  'Not registered yet?': 'ಇನ್ನೂ ನೋಂದಾಯಿಸಿಲ್ಲವೇ?',
  'Please enter your full name.': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು ನಮೂದಿಸಿ.',
  'Please enter your mobile number.': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
  'Mobile number should have at least 10 digits.': 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಲ್ಲಿ ಕನಿಷ್ಠ 10 ಅಂಕೆಗಳಿರಬೇಕು.',
  'Mobile number must be exactly 10 digits.': 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಿಖರವಾಗಿ 10 ಅಂಕೆಗಳಾಗಿರಬೇಕು.',
  'That name looks too short.': 'ಹೆಸರು ತುಂಬಾ ಚಿಕ್ಕದಾಗಿದೆ.',

  // registration form
  'Your details': 'ನಿಮ್ಮ ವಿವರಗಳು',
  'Employee ID': 'ಉದ್ಯೋಗಿ ಐಡಿ',
  Designation: 'ಹುದ್ದೆ',
  'Select designation': 'ಹುದ್ದೆ ಆಯ್ಕೆಮಾಡಿ',
  'Associate name': 'ಉದ್ಯೋಗಿಯ ಹೆಸರು',
  'As per company records': 'ಕಂಪನಿ ದಾಖಲೆಗಳಂತೆ',
  'WhatsApp mobile number': 'ವಾಟ್ಸಾಪ್ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
  'Your QR pass will be shared here.': 'ನಿಮ್ಮ QR ಪಾಸ್ ಈ ಸಂಖ್ಯೆಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
  '10-digit number. Your QR pass will be shared here.': '10 ಅಂಕೆಗಳ ಸಂಖ್ಯೆ. ನಿಮ್ಮ QR ಪಾಸ್ ಈ ಸಂಖ್ಯೆಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
  'Are you willing to attend Foundation Day?': 'ನೀವು ಫೌಂಡೇಶನ್ ಡೇಗೆ ಹಾಜರಾಗುವಿರಾ?',
  'Numbers only, as on your ID card': 'ನಿಮ್ಮ ಐಡಿ ಕಾರ್ಡ್‌ನಲ್ಲಿರುವಂತೆ ಅಂಕೆಗಳು ಮಾತ್ರ',
  'Please enter your Employee ID.': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಉದ್ಯೋಗಿ ಐಡಿ ನಮೂದಿಸಿ.',
  'e.g. 12345': 'ಉದಾ. 12345',
  'Registered': 'ನೋಂದಾಯಿಸಲಾಗಿದೆ',
  'Under review': 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
  'Not approved': 'ಅನುಮೋದಿಸಲಾಗಿಲ್ಲ',
  'QR pass ready': 'QR ಪಾಸ್ ಸಿದ್ಧ',
  'This registration was not approved. Please contact the IR department.': 'ಈ ನೋಂದಣಿಯನ್ನು ಅನುಮೋದಿಸಲಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು IR ವಿಭಾಗವನ್ನು ಸಂಪರ್ಕಿಸಿ.',
  'Your QR pass will appear here automatically once it is approved. You can close this page and come back later.': 'ಅನುಮೋದನೆಯಾದ ತಕ್ಷಣ ನಿಮ್ಮ QR ಪಾಸ್ ಇಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಕಾಣಿಸುತ್ತದೆ. ನೀವು ಈ ಪುಟವನ್ನು ಮುಚ್ಚಿ ನಂತರ ಮರಳಬಹುದು.',
  'Each person gets their own QR pass once approved.': 'ಅನುಮೋದನೆಯ ನಂತರ ಪ್ರತಿಯೊಬ್ಬರಿಗೂ ಅವರದೇ QR ಪಾಸ್ ಸಿಗುತ್ತದೆ.',
  'You': 'ನೀವು',
  'Associate entry pass': 'ಅಸೋಸಿಯೇಟ್ ಪ್ರವೇಶ ಪಾಸ್',
  'Family member entry pass': 'ಕುಟುಂಬ ಸದಸ್ಯರ ಪ್ರವೇಶ ಪಾಸ್',
  'Emp ID': 'ಉದ್ಯೋಗಿ ಐಡಿ',
  'Name': 'ಹೆಸರು',
  'Relationship': 'ಸಂಬಂಧ',
  'Safety First': 'ಸುರಕ್ಷತೆ ಮೊದಲು',
  'Wear Your Safety Gear': 'ನಿಮ್ಮ ಸುರಕ್ಷತಾ ಸಾಧನಗಳನ್ನು ಧರಿಸಿ',
  'Spouse': 'ಸಂಗಾತಿ',
  'Father': 'ತಂದೆ',
  'Mother': 'ತಾಯಿ',
  'Child': 'ಮಗು',
  'Checking…': 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…',
  'Verifying with company records…': 'ಕಂಪನಿ ದಾಖಲೆಗಳೊಂದಿಗೆ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…',
  'Enter your Employee ID. Your name and designation will be filled in from company records.': 'ನಿಮ್ಮ ಉದ್ಯೋಗಿ ಐಡಿ ನಮೂದಿಸಿ. ನಿಮ್ಮ ಹೆಸರು ಮತ್ತು ಹುದ್ದೆಯನ್ನು ಕಂಪನಿ ದಾಖಲೆಗಳಿಂದ ತುಂಬಲಾಗುತ್ತದೆ.',
  'Verified — you are eligible to register': 'ಪರಿಶೀಲಿಸಲಾಗಿದೆ — ನೀವು ನೋಂದಾಯಿಸಲು ಅರ್ಹರು',
  'Already registered': 'ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಲಾಗಿದೆ',
  'This Employee ID is not in the company records. Check the number, or contact the IR department.': 'ಈ ಉದ್ಯೋಗಿ ಐಡಿ ಕಂಪನಿ ದಾಖಲೆಗಳಲ್ಲಿ ಇಲ್ಲ. ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಅಥವಾ IR ವಿಭಾಗವನ್ನು ಸಂಪರ್ಕಿಸಿ.',
  'Please wait while we verify your Employee ID.': 'ನಿಮ್ಮ ಉದ್ಯೋಗಿ ಐಡಿ ಪರಿಶೀಲಿಸುವವರೆಗೆ ದಯವಿಟ್ಟು ಕಾಯಿರಿ.',
  'Could not verify right now. Check your connection and retype the ID.': 'ಈಗ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಐಡಿ ಮರು ನಮೂದಿಸಿ.',
  '✓ Employee ID available': '✓ ಉದ್ಯೋಗಿ ಐಡಿ ಲಭ್ಯವಿದೆ',
  'About you': 'ನಿಮ್ಮ ಬಗ್ಗೆ',
  'For your event ID card and meals': 'ನಿಮ್ಮ ಗುರುತಿನ ಚೀಟಿ ಮತ್ತು ಊಟಕ್ಕಾಗಿ',
  'Associate food preference': 'ಆಹಾರದ ಆದ್ಯತೆ',
  'Close-up picture for event ID card': 'ಗುರುತಿನ ಚೀಟಿಗಾಗಿ ಸ್ಪಷ್ಟ ಭಾವಚಿತ್ರ',
  Transport: 'ಸಾರಿಗೆ',
  'Transport required?': 'ಸಾರಿಗೆ ಸೌಲಭ್ಯ ಬೇಕೇ?',
  'Route name': 'ಮಾರ್ಗದ ಹೆಸರು',
  'Select route': 'ಮಾರ್ಗ ಆಯ್ಕೆಮಾಡಿ',
  'Nearby landmark': 'ಹತ್ತಿರದ ಹೆಗ್ಗುರುತು',
  'For pickup': 'ಪಿಕಪ್‌ಗಾಗಿ',
  Family: 'ಕುಟುಂಬ',
  'Are you coming along with your family?': 'ನೀವು ಕುಟುಂಬದೊಂದಿಗೆ ಬರುತ್ತೀರಾ?',
  'Spouse, Child-1, Child-2, Father & Mother (up to 5). No nomination needed for a child up to 2 years. Each gets their own pass.':
    'ಸಂಗಾತಿ, ಮಗು-1, ಮಗು-2, ತಂದೆ ಮತ್ತು ತಾಯಿ (ಗರಿಷ್ಠ 5). 2 ವರ್ಷದೊಳಗಿನ ಮಗುವಿಗೆ ನಾಮ ನಿರ್ದೇಶನ ಅಗತ್ಯವಿಲ್ಲ. ಪ್ರತಿಯೊಬ್ಬರಿಗೂ ಪ್ರತ್ಯೇಕ ಪಾಸ್.',
  'Only 2 children (Child-1 and Child-2) can be added.': 'ಕೇವಲ 2 ಮಕ್ಕಳನ್ನು (ಮಗು-1 ಮತ್ತು ಮಗು-2) ಸೇರಿಸಬಹುದು.',
  Relationship: 'ಸಂಬಂಧ',
  Select: 'ಆಯ್ಕೆಮಾಡಿ',
  Name: 'ಹೆಸರು',
  Age: 'ವಯಸ್ಸು',
  Years: 'ವರ್ಷ',
  Gender: 'ಲಿಂಗ',
  'Food preference': 'ಆಹಾರದ ಆದ್ಯತೆ',
  Photo: 'ಭಾವಚಿತ್ರ',
  Yes: 'ಹೌದು',
  No: 'ಇಲ್ಲ',
  Veg: 'ಸಸ್ಯಾಹಾರ',
  'Non-veg': 'ಮಾಂಸಾಹಾರ',
  Male: 'ಗಂಡು',
  Female: 'ಹೆಣ್ಣು',
  Other: 'ಇತರೆ',
  Spouse: 'ಸಂಗಾತಿ',
  Father: 'ತಂದೆ',
  Mother: 'ತಾಯಿ',
  Child: 'ಮಗು',
  'Take photo': 'ಫೋಟೋ ತೆಗೆಯಿರಿ',
  Retake: 'ಮತ್ತೆ ತೆಗೆಯಿರಿ',
  Gallery: 'ಗ್ಯಾಲರಿ',
  'JPG format · max 5 MB · clear close-up of the face': 'JPG ಸ್ವರೂಪ · ಗರಿಷ್ಠ 5 MB · ಮುಖದ ಸ್ಪಷ್ಟ ಚಿತ್ರ',
  'Add family member': 'ಕುಟುಂಬದ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ',
  'Family member': 'ಕುಟುಂಬದ ಸದಸ್ಯ',
  'Maximum 5 family members': 'ಗರಿಷ್ಠ 5 ಕುಟುಂಬ ಸದಸ್ಯರು',
  Next: 'ಮುಂದೆ',
  Back: 'ಹಿಂದೆ',
  'Submit response': 'ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ',
  'Submitting…': 'ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ…',
  'Declaration & consent': 'ಘೋಷಣೆ ಮತ್ತು ಒಪ್ಪಿಗೆ',
  'Associate registration': 'ಉದ್ಯೋಗಿ ನೋಂದಣಿ',
  'Takes about 2 minutes. You and each family member get a QR pass once approved.': 'ಸುಮಾರು 2 ನಿಮಿಷ. ಅನುಮೋದನೆಯ ನಂತರ ನಿಮಗೆ ಮತ್ತು ಪ್ರತಿ ಕುಟುಂಬ ಸದಸ್ಯರಿಗೆ QR ಪಾಸ್ ಸಿಗುತ್ತದೆ.',
  'Need help with registration?': 'ನೋಂದಣಿಗೆ ಸಹಾಯ ಬೇಕೇ?',
  'Coordinator contact details will be shared here soon.': 'ಸಂಯೋಜಕರ ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ಶೀಘ್ರದಲ್ಲೇ ಇಲ್ಲಿ ನೀಡಲಾಗುವುದು.',
  'Already registered?': 'ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಿದ್ದೀರಾ?',
  'Your details are only used for this event.': 'ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಈ ಕಾರ್ಯಕ್ರಮಕ್ಕೆ ಮಾತ್ರ ಬಳಸಲಾಗುತ್ತದೆ.',
  'Not attending this time?': 'ಈ ಬಾರಿ ಹಾಜರಾಗುತ್ತಿಲ್ಲವೇ?',
  'We\'ll record your response; no pass is created. If your plans change, fill in the form again and choose “Yes”.':
    'ನಿಮ್ಮ ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ದಾಖಲಿಸುತ್ತೇವೆ; ಪಾಸ್ ರಚಿಸಲಾಗುವುದಿಲ್ಲ. ಯೋಜನೆ ಬದಲಾದರೆ, ಫಾರ್ಮ್ ಮತ್ತೆ ಭರ್ತಿ ಮಾಡಿ “ಹೌದು” ಆಯ್ಕೆಮಾಡಿ.',
  'Choose Yes to add your food preference, photo, transport and family. Choose No to just record your response.':
    'ಆಹಾರ, ಭಾವಚಿತ್ರ, ಸಾರಿಗೆ ಮತ್ತು ಕುಟುಂಬದ ವಿವರ ಸೇರಿಸಲು “ಹೌದು” ಆಯ್ಕೆಮಾಡಿ. ಪ್ರತಿಕ್ರಿಯೆ ಮಾತ್ರ ದಾಖಲಿಸಲು “ಇಲ್ಲ” ಆಯ್ಕೆಮಾಡಿ.',
  'Thank you': 'ಧನ್ಯವಾದಗಳು',
  'Back to the form': 'ಫಾರ್ಮ್‌ಗೆ ಹಿಂತಿರುಗಿ',

  // validation
  'Employee ID must be numbers only (1–15 digits).': 'ಉದ್ಯೋಗಿ ಐಡಿ ಅಂಕೆಗಳು ಮಾತ್ರ ಇರಬೇಕು (1–15 ಅಂಕೆಗಳು).',
  'This Employee ID is already registered. Use “Find my pass” or contact the coordinator.': 'ಈ ಉದ್ಯೋಗಿ ಐಡಿ ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಲಾಗಿದೆ. “ನನ್ನ ಪಾಸ್ ಹುಡುಕಿ” ಬಳಸಿ ಅಥವಾ ಸಂಯೋಜಕರನ್ನು ಸಂಪರ್ಕಿಸಿ.',
  'Select your designation.': 'ನಿಮ್ಮ ಹುದ್ದೆ ಆಯ್ಕೆಮಾಡಿ.',
  'Please enter your name.': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಹೆಸರು ನಮೂದಿಸಿ.',
  'Please enter your WhatsApp number.': 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ವಾಟ್ಸಾಪ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
  'WhatsApp number should have at least 10 digits.': 'ವಾಟ್ಸಾಪ್ ಸಂಖ್ಯೆಯಲ್ಲಿ ಕನಿಷ್ಠ 10 ಅಂಕೆಗಳಿರಬೇಕು.',
  'WhatsApp number must be exactly 10 digits.': 'ವಾಟ್ಸಾಪ್ ಸಂಖ್ಯೆ ನಿಖರವಾಗಿ 10 ಅಂಕೆಗಳಾಗಿರಬೇಕು.',
  'Please choose Yes or No.': 'ದಯವಿಟ್ಟು ಹೌದು ಅಥವಾ ಇಲ್ಲ ಆಯ್ಕೆಮಾಡಿ.',
  'Choose your food preference.': 'ನಿಮ್ಮ ಆಹಾರದ ಆದ್ಯತೆ ಆಯ್ಕೆಮಾಡಿ.',
  'Add a close-up photo for your event ID card.': 'ಗುರುತಿನ ಚೀಟಿಗಾಗಿ ಸ್ಪಷ್ಟ ಭಾವಚಿತ್ರ ಸೇರಿಸಿ.',
  'Add at least one family member, or choose “No”.': 'ಕನಿಷ್ಠ ಒಬ್ಬ ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ, ಅಥವಾ “ಇಲ್ಲ” ಆಯ್ಕೆಮಾಡಿ.',
  'Choose the relationship.': 'ಸಂಬಂಧ ಆಯ್ಕೆಮಾಡಿ.',
  'Enter their name.': 'ಅವರ ಹೆಸರು ನಮೂದಿಸಿ.',
  'Enter age (0–120).': 'ವಯಸ್ಸು ನಮೂದಿಸಿ (0–120).',
  'Choose gender.': 'ಲಿಂಗ ಆಯ್ಕೆಮಾಡಿ.',
  'Choose food preference.': 'ಆಹಾರದ ಆದ್ಯತೆ ಆಯ್ಕೆಮಾಡಿ.',
  'Add a photo.': 'ಭಾವಚಿತ್ರ ಸೇರಿಸಿ.',
  'That photo is too small. Please choose a clear photo of the face.': 'ಈ ಭಾವಚಿತ್ರ ತುಂಬಾ ಚಿಕ್ಕದಾಗಿದೆ. ದಯವಿಟ್ಟು ಮುಖದ ಸ್ಪಷ್ಟ ಭಾವಚಿತ್ರ ಆಯ್ಕೆಮಾಡಿ.',
  'Choose your route.': 'ನಿಮ್ಮ ಮಾರ್ಗ ಆಯ್ಕೆಮಾಡಿ.',
  'Enter a nearby landmark for pickup.': 'ಪಿಕಪ್‌ಗಾಗಿ ಹತ್ತಿರದ ಹೆಗ್ಗುರುತು ನಮೂದಿಸಿ.',
  'Please accept the declaration to continue.': 'ಮುಂದುವರಿಯಲು ದಯವಿಟ್ಟು ಘೋಷಣೆಯನ್ನು ಒಪ್ಪಿಕೊಳ್ಳಿ.',

  // pass page
  'Awaiting approval': 'ಅನುಮೋದನೆಗೆ ಕಾಯಲಾಗುತ್ತಿದೆ',
  'Waiting for approval': 'ಅನುಮೋದನೆಗೆ ಕಾಯಲಾಗುತ್ತಿದೆ',
  'Registration rejected': 'ನೋಂದಣಿ ತಿರಸ್ಕರಿಸಲಾಗಿದೆ',
  Cancelled: 'ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ',
  'Checked in': 'ಪ್ರವೇಶಿಸಿದ್ದಾರೆ',
  'Valid for entry': 'ಪ್ರವೇಶಕ್ಕೆ ಮಾನ್ಯ',
  'Your registration is being reviewed. Your QR pass will appear here automatically once it is approved.':
    'ನಿಮ್ಮ ನೋಂದಣಿ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ. ಅನುಮೋದನೆಯಾದ ನಂತರ ನಿಮ್ಮ QR ಪಾಸ್ ಇಲ್ಲಿ ತಾನಾಗಿಯೇ ಕಾಣಿಸುತ್ತದೆ.',
  "Show this code if the QR can't be scanned": 'QR ಸ್ಕ್ಯಾನ್ ಆಗದಿದ್ದರೆ ಈ ಕೋಡ್ ತೋರಿಸಿ',
  'Registration number': 'ನೋಂದಣಿ ಸಂಖ್ಯೆ',
  Attendee: 'ಹಾಜರಾಗುವವರು',
  'Save JPG': 'JPG ಉಳಿಸಿ',
  'Save PNG': 'PNG ಉಳಿಸಿ',
  Print: 'ಮುದ್ರಿಸಿ',
  Share: 'ಹಂಚಿಕೊಳ್ಳಿ',
  "You're registered!": 'ನೀವು ನೋಂದಾಯಿಸಿದ್ದೀರಿ!',
  'Download your QR pass as JPG or PNG': 'ನಿಮ್ಮ QR ಪಾಸ್ ಅನ್ನು JPG ಅಥವಾ PNG ಆಗಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ',
  under: 'ಗರಿಷ್ಠ',
  'Increase screen brightness at entry': 'ಪ್ರವೇಶದಲ್ಲಿ ಪರದೆಯ ಪ್ರಕಾಶ ಹೆಚ್ಚಿಸಿ',
  'A bright screen scans fastest — keep the QR flat and steady.': 'ಪ್ರಕಾಶಮಾನ ಪರದೆ ವೇಗವಾಗಿ ಸ್ಕ್ಯಾನ್ ಆಗುತ್ತದೆ — QR ಅನ್ನು ಸ್ಥಿರವಾಗಿ ಹಿಡಿಯಿರಿ.',
  'Works without internet — save a screenshot': 'ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದೆಯೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ — ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಉಳಿಸಿ',
  'This pass is stored on your phone. A screenshot or saved image works just as well.': 'ಈ ಪಾಸ್ ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ಉಳಿದಿದೆ. ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಥವಾ ಉಳಿಸಿದ ಚಿತ್ರವೂ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
};

function initialLang() {
  try { return localStorage.getItem(KEY) === 'kn' ? 'kn' : 'en'; } catch { return 'en'; }
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const value = useMemo(() => ({
    lang,
    setLang: (l) => { setLangState(l); try { localStorage.setItem(KEY, l); } catch { /* not remembered */ } },
    t: (s) => (lang === 'kn' && typeof s === 'string' && KN[s]) || s,
  }), [lang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** <T>English text</T> renders the selected language. */
export function T({ children }) {
  const { t } = useLang();
  return t(children);
}

/** EN | ಕನ್ನಡ switch for the header. */
export function LangSwitch({ className = '' }) {
  const { lang, setLang } = useLang();
  const btn = (id, label) => (
    <button type="button" onClick={() => setLang(id)} aria-pressed={lang === id} lang={id}
      className={`h-8 rounded-md px-2.5 text-[13px] font-semibold transition ${lang === id ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900'}`}>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Language" className={`inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 ring-1 ring-slate-200 ${className}`}>
      {btn('en', 'EN')}
      {btn('kn', 'ಕನ್ನಡ')}
    </div>
  );
}
