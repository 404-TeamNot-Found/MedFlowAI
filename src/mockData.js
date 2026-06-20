// MedFlow AI — mock clinical intake data.
// In production these objects would be produced by the extraction + triage
// pipeline running on top of OSCAR EMR. For the hackathon MVP they are static.

// Triage categories — a safety-focused severity ladder.
export const CATEGORIES = {
  red: {
    key: 'red',
    label: 'Urgent / Critical',
    short: 'Urgent',
    color: '#dc2626',
    bg: '#fef2f2',
    desc: 'Critical findings requiring immediate physician attention.'
  },
  orange: {
    key: 'orange',
    label: 'Physician Review',
    short: 'Review',
    color: '#ea580c',
    bg: '#fff7ed',
    desc: 'Clinical decisions that require a physician.'
  },
  yellow: {
    key: 'yellow',
    label: 'Administrative Clinical',
    short: 'Admin',
    color: '#ca8a04',
    bg: '#fefce8',
    desc: 'Routine clinical work that staff can action.'
  },
  green: {
    key: 'green',
    label: 'Informational',
    short: 'Info',
    color: '#16a34a',
    bg: '#f0fdf4',
    desc: 'For the record. No action required.'
  },
  grey: {
    key: 'grey',
    label: 'Uncertain — Manual Review',
    short: 'Uncertain',
    color: '#64748b',
    bg: '#f8fafc',
    desc: 'AI confidence below threshold. Flagged for a human to triage.'
  }
}

// Patient match status: matched | multiple | none
export const FAXES = [
  {
    id: 'fx-1042',
    title: 'Critical Lab — Potassium 6.8 mmol/L',
    sender: 'LifeLabs — Mississauga',
    senderType: 'Laboratory',
    receivedAt: '2026-06-20T08:12:00',
    category: 'red',
    priority: 1,
    confidence: 0.97,
    docType: 'Lab Result',
    aiSummary:
      'Critically high serum potassium (6.8 mmol/L; ref 3.5–5.1) for Margaret Chen. Panic value flagged by lab. Patient is on lisinopril and spironolactone — combination raises hyperkalemia risk. Immediate physician review recommended.',
    flags: ['Panic value', 'Drug interaction risk', 'Time-sensitive'],
    extracted: {
      patientName: 'Margaret Chen',
      dob: '1948-03-14',
      healthCard: '5821-447-902-ON',
      orderingProvider: 'Dr. A. Okafor',
      pharmacy: null,
      values: [
        { name: 'Potassium', value: '6.8', unit: 'mmol/L', range: '3.5–5.1', flag: 'CRITICAL HIGH', prior: { value: '5.2', date: '2026-03-02' } },
        { name: 'Creatinine', value: '142', unit: 'µmol/L', range: '45–90', flag: 'HIGH', prior: { value: '118', date: '2026-03-02' } },
        { name: 'eGFR', value: '38', unit: 'mL/min', range: '>60', flag: 'LOW', prior: { value: '48', date: '2026-03-02' } }
      ],
      medications: ['Lisinopril 10mg daily', 'Spironolactone 25mg daily']
    },
    match: {
      status: 'matched',
      patientId: 'P-00781',
      confidence: 0.99,
      patient: {
        name: 'Margaret Chen',
        dob: '1948-03-14',
        healthCard: '5821-447-902-ON',
        phone: '(905) 555-0148',
        familyDoc: 'Dr. A. Okafor'
      }
    },
    actions: [
      { label: 'Escalate to physician now', type: 'primary', kind: 'escalate' },
      { label: 'Hold ACE inhibitor + spironolactone', type: 'default', kind: 'med' },
      { label: 'Order repeat lytes + ECG', type: 'default', kind: 'order' }
    ],
    original: `LIFELABS — STAT CHEMISTRY REPORT
Mississauga, ON

PATIENT: CHEN, MARGARET            DOB: 14-Mar-1948
HC#: 5821-447-902-ON               SEX: F
ORDERING MD: Dr. A. Okafor

COLLECTED: 20-Jun-2026 06:40
REPORTED:  20-Jun-2026 08:05

TEST              RESULT     REF RANGE      FLAG
Potassium         6.8        3.5-5.1        ** CRITICAL HIGH **
Sodium            138        135-145
Creatinine        142        45-90          HIGH
eGFR              38         >60            LOW
Chloride          101        98-107

** CRITICAL VALUE PHONED TO CLINIC LINE — NO ANSWER, FAXED **
Hemolysis: None detected.`
  },
  {
    id: 'fx-1043',
    title: 'Cardiology Consult — Post-MI Follow-up',
    sender: 'Trillium Cardiology Associates',
    senderType: 'Specialist',
    receivedAt: '2026-06-20T08:47:00',
    category: 'orange',
    priority: 2,
    confidence: 0.91,
    docType: 'Specialist Report',
    aiSummary:
      'Dr. Patel reports James Whitfield is stable 6 weeks post-NSTEMI. Recommends adding empagliflozin, up-titrating bisoprolol, and repeat echo in 3 months. Requires physician review to action medication changes and book follow-up.',
    flags: ['New medication recommended', 'Follow-up echo needed'],
    extracted: {
      patientName: 'James Whitfield',
      dob: '1961-11-02',
      healthCard: '4490-118-735-ON',
      orderingProvider: 'Dr. R. Patel (Cardiology)',
      pharmacy: null,
      values: [{ name: 'LVEF (echo)', value: '42', unit: '%', range: '>55', flag: 'LOW', prior: { value: '35', date: '2026-04-20' } }],
      medications: ['Bisoprolol 2.5mg daily', 'Empagliflozin 10mg daily (recommended)']
    },
    match: {
      status: 'matched',
      patientId: 'P-00219',
      confidence: 0.96,
      patient: {
        name: 'James Whitfield',
        dob: '1961-11-02',
        healthCard: '4490-118-735-ON',
        phone: '(416) 555-0199',
        familyDoc: 'Dr. S. Mehta'
      }
    },
    actions: [
      { label: 'Approve medication changes', type: 'primary', kind: 'med' },
      { label: 'Book follow-up echo (3 mo)', type: 'default', kind: 'order' },
      { label: 'Schedule physician follow-up', type: 'default', kind: 'schedule' }
    ],
    original: `TRILLIUM CARDIOLOGY ASSOCIATES
Consultation Note

RE: WHITFIELD, JAMES   DOB: 02-Nov-1961   HC#: 4490-118-735-ON
DATE OF VISIT: 18-Jun-2026

Dear Dr. Mehta,

Thank you for referring Mr. Whitfield, seen today in follow-up
6 weeks after his NSTEMI. He is clinically stable, no chest pain,
NYHA class I. Echo shows LVEF 42%.

RECOMMENDATIONS:
1. Add empagliflozin 10mg daily (HFrEF benefit).
2. Up-titrate bisoprolol to 5mg daily as tolerated.
3. Continue dual antiplatelet therapy.
4. Repeat echocardiogram in 3 months.

I will see him again in 3 months.

Sincerely,
Dr. R. Patel, MD FRCPC`
  },
  {
    id: 'fx-1044',
    title: 'Refill Request — Atorvastatin 40mg',
    sender: 'Shoppers Drug Mart #1284',
    senderType: 'Pharmacy',
    receivedAt: '2026-06-20T09:05:00',
    category: 'yellow',
    priority: 3,
    confidence: 0.94,
    docType: 'Refill Request',
    aiSummary:
      'Pharmacy refill request for Priya Anand — atorvastatin 40mg, 0 repeats remaining. Last lipid panel 14 months ago. Routine renewal; consider ordering lipids given monitoring interval.',
    flags: ['Lipid panel overdue (14 mo)'],
    extracted: {
      patientName: 'Priya Anand',
      dob: '1979-07-21',
      healthCard: '6612-903-451-ON',
      orderingProvider: null,
      pharmacy: 'Shoppers Drug Mart #1284, Brampton',
      values: [],
      medications: ['Atorvastatin 40mg daily — 90 days, 0 repeats']
    },
    match: {
      status: 'matched',
      patientId: 'P-00533',
      confidence: 0.93,
      patient: {
        name: 'Priya Anand',
        dob: '1979-07-21',
        healthCard: '6612-903-451-ON',
        phone: '(905) 555-0172',
        familyDoc: 'Dr. A. Okafor'
      }
    },
    actions: [
      { label: 'Approve refill', type: 'primary', kind: 'med' },
      { label: 'Approve + order lipid panel', type: 'default', kind: 'order' },
      { label: 'Decline — book review first', type: 'default', kind: 'schedule' }
    ],
    original: `SHOPPERS DRUG MART #1284 — Brampton
PRESCRIPTION RENEWAL REQUEST

PATIENT: ANAND, PRIYA   DOB: 21-Jul-1979
HC#: 6612-903-451-ON

MEDICATION: Atorvastatin 40mg
SIG: 1 tablet PO daily
QTY: 90    REPEATS REMAINING: 0
LAST FILLED: 12-Jun-2026

Please authorize renewal. Fax response to 905-555-2840.`
  },
  {
    id: 'fx-1045',
    title: 'Referral Acknowledgement — Dermatology',
    sender: 'Skin Health Centre',
    senderType: 'Specialist',
    receivedAt: '2026-06-20T09:31:00',
    category: 'green',
    priority: 4,
    confidence: 0.95,
    docType: 'Referral Update',
    aiSummary:
      'Dermatology has received the referral for Daniel Osei and booked an appointment for 12-Aug-2026. Informational — no action required. Referral loop updated to "appointment booked".',
    flags: [],
    extracted: {
      patientName: 'Daniel Osei',
      dob: '1990-02-09',
      healthCard: '7723-554-118-ON',
      orderingProvider: 'Dr. S. Mehta',
      pharmacy: null,
      values: [],
      medications: []
    },
    match: {
      status: 'matched',
      patientId: 'P-00910',
      confidence: 0.97,
      patient: {
        name: 'Daniel Osei',
        dob: '1990-02-09',
        healthCard: '7723-554-118-ON',
        phone: '(647) 555-0133',
        familyDoc: 'Dr. S. Mehta'
      }
    },
    actions: [
      { label: 'Mark referral as booked', type: 'primary', kind: 'schedule' },
      { label: 'File to chart', type: 'default', kind: 'file' }
    ],
    original: `SKIN HEALTH CENTRE
Referral Acknowledgement

PATIENT: OSEI, DANIEL   DOB: 09-Feb-1990
REFERRING MD: Dr. S. Mehta

We have received your referral dated 02-Jun-2026.
An appointment has been scheduled:

   DATE: 12-Aug-2026  10:15
   PROVIDER: Dr. L. Nguyen, Dermatology

No action required. The patient has been notified by mail.`
  },
  {
    id: 'fx-1046',
    title: 'Handwritten Fax — Partial Patient Info',
    sender: 'Unknown sender (902 area code)',
    senderType: 'Unknown',
    receivedAt: '2026-06-20T09:58:00',
    category: 'grey',
    priority: 3,
    confidence: 0.41,
    docType: 'Unclassified',
    aiSummary:
      'Low-confidence extraction. Document appears handwritten and partially illegible. A medication name and a partial date of birth were detected, but no health card and no clear sender. Flagged for manual review rather than auto-routing.',
    flags: ['Low OCR confidence', 'No health card detected', 'Unidentified sender'],
    extracted: {
      patientName: 'R. Thompson (?)',
      dob: '19??-09-30',
      healthCard: null,
      orderingProvider: null,
      pharmacy: null,
      values: [],
      medications: ['Warfarin (dose illegible)']
    },
    match: {
      status: 'multiple',
      candidates: [
        { patientId: 'P-00444', name: 'Robert Thompson', dob: '1955-09-30', healthCard: '3391-220-887-ON' },
        { patientId: 'P-00702', name: 'Rachel Thompson', dob: '1988-09-30', healthCard: '8810-334-905-ON' }
      ]
    },
    actions: [
      { label: 'Send to manual review queue', type: 'primary', kind: 'review' },
      { label: 'Request resend from sender', type: 'default', kind: 'file' }
    ],
    original: `[ HANDWRITTEN FAX — OCR CONFIDENCE LOW ]

   To: Family clinic
   Re: ___ Thompson    DOB: __/09/30

   Pt on warfarin, INR ___ today
   please ___ dose adjust ___
   call back ___

   [signature illegible]`
  },
  {
    id: 'fx-1047',
    title: 'New Patient Fax — No EMR Match',
    sender: 'Walk-In Clinic — Hamilton',
    senderType: 'Clinic',
    receivedAt: '2026-06-20T10:22:00',
    category: 'orange',
    priority: 2,
    confidence: 0.88,
    docType: 'Transfer of Care',
    aiSummary:
      'Transfer-of-care summary for Sofia Russo, who is not found in the EMR. Extraction confidence is high but no matching chart exists. MedFlow has pre-filled a New Patient Profile from the fax for one-click creation.',
    flags: ['No EMR match', 'New patient candidate'],
    extracted: {
      patientName: 'Sofia Russo',
      dob: '1995-05-17',
      healthCard: '9904-771-220-ON',
      orderingProvider: 'Dr. K. Bauer (Walk-in)',
      pharmacy: 'Rexall — Hamilton',
      values: [{ name: 'BP', value: '152/96', unit: 'mmHg', range: '<130/80', flag: 'HIGH', prior: { value: '146/92', date: '2026-05-30' } }],
      medications: ['Amlodipine 5mg daily (started today)']
    },
    match: {
      status: 'none',
      prefill: {
        name: 'Sofia Russo',
        dob: '1995-05-17',
        healthCard: '9904-771-220-ON',
        phone: '(289) 555-0156',
        pharmacy: 'Rexall — Hamilton'
      }
    },
    actions: [
      { label: 'Create New Patient Profile', type: 'primary', kind: 'create' },
      { label: 'Search EMR manually', type: 'default', kind: 'search' }
    ],
    original: `HAMILTON WALK-IN CLINIC
Transfer of Care Summary

PATIENT: RUSSO, SOFIA   DOB: 17-May-1995
HC#: 9904-771-220-ON   PHONE: 289-555-0156

Seen today for newly elevated BP 152/96.
Started amlodipine 5mg daily.
Patient relocating, requests transfer to your clinic.
Pharmacy: Rexall, Hamilton.

Please arrange follow-up in 4 weeks.
Dr. K. Bauer`
  },
  {
    // Duplicate re-fax of the critical potassium lab (fx-1042) — LifeLabs
    // re-sent the same panic value 8 minutes later. Same patient, same values.
    id: 'fx-1048',
    title: 'Critical Lab — Potassium 6.8 mmol/L',
    sender: 'LifeLabs — Mississauga',
    senderType: 'Laboratory',
    receivedAt: '2026-06-20T08:20:00',
    category: 'red',
    priority: 1,
    confidence: 0.96,
    docType: 'Lab Result',
    aiSummary:
      'Critically high serum potassium (6.8 mmol/L; ref 3.5–5.1) for Margaret Chen. This appears to be a re-transmission of an earlier fax received at 08:12.',
    flags: ['Panic value', 'Possible duplicate'],
    extracted: {
      patientName: 'Margaret Chen',
      dob: '1948-03-14',
      healthCard: '5821-447-902-ON',
      orderingProvider: 'Dr. A. Okafor',
      pharmacy: null,
      values: [
        { name: 'Potassium', value: '6.8', unit: 'mmol/L', range: '3.5–5.1', flag: 'CRITICAL HIGH', prior: { value: '5.2', date: '2026-03-02' } },
        { name: 'Creatinine', value: '142', unit: 'µmol/L', range: '45–90', flag: 'HIGH', prior: { value: '118', date: '2026-03-02' } },
        { name: 'eGFR', value: '38', unit: 'mL/min', range: '>60', flag: 'LOW', prior: { value: '48', date: '2026-03-02' } }
      ],
      medications: ['Lisinopril 10mg daily', 'Spironolactone 25mg daily']
    },
    match: {
      status: 'matched',
      patientId: 'P-00781',
      confidence: 0.99,
      patient: {
        name: 'Margaret Chen',
        dob: '1948-03-14',
        healthCard: '5821-447-902-ON',
        phone: '(905) 555-0148',
        familyDoc: 'Dr. A. Okafor'
      }
    },
    actions: [
      { label: 'Escalate to physician now', type: 'primary', kind: 'escalate' },
      { label: 'Order repeat lytes + ECG', type: 'default', kind: 'order' }
    ],
    original: `LIFELABS — STAT CHEMISTRY REPORT  [RE-SENT]
Mississauga, ON

PATIENT: CHEN, MARGARET            DOB: 14-Mar-1948
HC#: 5821-447-902-ON              SEX: F
ORDERING MD: Dr. A. Okafor

COLLECTED: 20-Jun-2026 06:40
REPORTED:  20-Jun-2026 08:05

TEST              RESULT     REF RANGE      FLAG
Potassium         6.8        3.5-5.1        ** CRITICAL HIGH **
Sodium            138        135-145
Creatinine        142        45-90          HIGH
eGFR              38         >60            LOW
Chloride          101        98-107

** DUPLICATE TRANSMISSION — earlier copy sent 08:05 **`
  }
]

// Continuity-of-care gaps — surfaced by the engine, independent of the inbox.
export const CARE_GAPS = [
  {
    id: 'gap-1',
    severity: 'high',
    patient: 'Margaret Chen',
    patientId: 'P-00781',
    type: 'Unreviewed abnormal lab',
    detail: 'Critical potassium (6.8) received today, not yet acknowledged.',
    age: 'Today'
  },
  {
    id: 'gap-2',
    severity: 'high',
    patient: 'Linda Park',
    patientId: 'P-00388',
    type: 'Referral never completed',
    detail: 'GI referral sent 14-Mar-2026, no acknowledgement received.',
    age: '98 days'
  },
  {
    id: 'gap-3',
    severity: 'medium',
    patient: 'Priya Anand',
    patientId: 'P-00533',
    type: 'Medication monitoring overdue',
    detail: 'On atorvastatin; lipid panel last done 14 months ago.',
    age: '14 mo'
  },
  {
    id: 'gap-4',
    severity: 'medium',
    patient: 'Omar Haddad',
    patientId: 'P-00611',
    type: 'Follow-up never scheduled',
    detail: 'Abnormal A1c (8.9%) flagged 02-Apr-2026; no follow-up booked.',
    age: '79 days'
  }
]

// ---------------------------------------------------------------------------
// Provider directory. CPSO = College of Physicians and Surgeons of Ontario
// registration number. Billing numbers are OHIP provider numbers (6 digits).
// ---------------------------------------------------------------------------
export const DOCTORS = {
  'dr-okafor': {
    id: 'dr-okafor',
    name: 'Dr. Adaeze Okafor',
    initials: 'AO',
    specialty: 'Family Medicine',
    credentials: 'MD, CCFP',
    cpso: '94217',
    billing: '481027',
    clinic: 'Maple Grove Family Health Team',
    address: '120 Eglinton Ave W, Suite 300, Mississauga, ON L5R 3E7',
    phone: '(905) 555-0100',
    fax: '(905) 555-0101',
    email: 'a.okafor@maplegrovefht.ca',
    panelSize: 1284
  },
  'dr-mehta': {
    id: 'dr-mehta',
    name: 'Dr. Sanjay Mehta',
    initials: 'SM',
    specialty: 'Family Medicine',
    credentials: 'MD, CCFP',
    cpso: '88341',
    billing: '472910',
    clinic: 'Maple Grove Family Health Team',
    address: '120 Eglinton Ave W, Suite 300, Mississauga, ON L5R 3E7',
    phone: '(905) 555-0100',
    fax: '(905) 555-0101',
    email: 's.mehta@maplegrovefht.ca',
    panelSize: 1106
  },
  'dr-patel': {
    id: 'dr-patel',
    name: 'Dr. Riya Patel',
    initials: 'RP',
    specialty: 'Cardiology',
    credentials: 'MD, FRCPC',
    cpso: '71820',
    billing: '331544',
    clinic: 'Trillium Cardiology Associates',
    address: '89 Queensway W, Suite 210, Mississauga, ON L5B 1B8',
    phone: '(905) 555-2210',
    fax: '(905) 555-2211',
    email: 'referrals@trilliumcardiology.ca',
    panelSize: null
  },
  'dr-singh': {
    id: 'dr-singh',
    name: 'Dr. Harpreet Singh',
    initials: 'HS',
    specialty: 'Gastroenterology',
    credentials: 'MD, FRCPC',
    cpso: '77410',
    billing: '298633',
    clinic: 'GTA Digestive Health',
    address: '2300 Eglinton Ave E, Suite 405, Scarborough, ON M1K 2M5',
    phone: '(416) 555-7740',
    fax: '(416) 555-7741',
    email: 'intake@gtadigestive.ca',
    panelSize: null
  },
  'dr-nguyen': {
    id: 'dr-nguyen',
    name: 'Dr. Linh Nguyen',
    initials: 'LN',
    specialty: 'Dermatology',
    credentials: 'MD, FRCPC',
    cpso: '80094',
    billing: '410288',
    clinic: 'Skin Health Centre',
    address: '500 University Ave, Suite 720, Toronto, ON M5G 1V7',
    phone: '(416) 555-3300',
    fax: '(416) 555-3301',
    email: 'reception@skinhealthcentre.ca',
    panelSize: null
  },
  'dr-bauer': {
    id: 'dr-bauer',
    name: 'Dr. Klaus Bauer',
    initials: 'KB',
    specialty: 'Family Medicine (Walk-in)',
    credentials: 'MD, CCFP(EM)',
    cpso: '65532',
    billing: '256190',
    clinic: 'Hamilton Walk-In Clinic',
    address: '755 Main St E, Hamilton, ON L8M 1L1',
    phone: '(905) 555-4820',
    fax: '(905) 555-4821',
    email: 'records@hamiltonwalkin.ca',
    panelSize: null
  }
}

// The signed-in provider (matches the avatar in the top bar).
export const CURRENT_DOCTOR_ID = 'dr-okafor'

// ---------------------------------------------------------------------------
// Patient EMR records. Ontario specifics: 10-digit OHIP health number with a
// 2-letter version code, Ontario area codes / postal codes, and real pharmacy
// chains operating in the province. Linked to DOCTORS by id.
// ---------------------------------------------------------------------------
export const PATIENTS = {
  'P-00781': {
    id: 'P-00781',
    name: 'Margaret Chen',
    dob: '1948-03-14',
    gender: 'Female',
    healthCard: '5821-447-902-KA',
    ohip: 'Eligible',
    phone: '(905) 555-0148',
    address: '42 Lakeshore Rd E, Mississauga, ON L5G 1C9',
    familyDoc: 'dr-okafor',
    pharmacy: 'Shoppers Drug Mart #842, Mississauga',
    allergies: ['Penicillin (hives)'],
    conditions: ['Hypertension', 'Chronic kidney disease (stage 3b)', 'Type 2 diabetes'],
    medications: ['Lisinopril 10mg daily', 'Spironolactone 25mg daily', 'Metformin 500mg BID'],
    lastVisit: '2026-05-28'
  },
  'P-00219': {
    id: 'P-00219',
    name: 'James Whitfield',
    dob: '1961-11-02',
    gender: 'Male',
    healthCard: '4490-118-735-RV',
    ohip: 'Eligible',
    phone: '(416) 555-0199',
    address: '17 Wellesley St E, Apt 904, Toronto, ON M4Y 1G1',
    familyDoc: 'dr-mehta',
    pharmacy: 'Rexall #1620, Toronto',
    allergies: ['No known drug allergies'],
    conditions: ['Coronary artery disease (NSTEMI Apr 2026)', 'Heart failure (HFrEF, LVEF 42%)'],
    medications: ['Bisoprolol 2.5mg daily', 'Atorvastatin 80mg daily', 'ASA 81mg daily', 'Ticagrelor 90mg BID'],
    lastVisit: '2026-06-11'
  },
  'P-00533': {
    id: 'P-00533',
    name: 'Priya Anand',
    dob: '1979-07-21',
    gender: 'Female',
    healthCard: '6612-903-451-MP',
    ohip: 'Eligible',
    phone: '(905) 555-0172',
    address: '88 Sandalwood Pkwy E, Brampton, ON L6Z 0E8',
    familyDoc: 'dr-okafor',
    pharmacy: 'Shoppers Drug Mart #1284, Brampton',
    allergies: ['Sulfa drugs (rash)'],
    conditions: ['Dyslipidemia'],
    medications: ['Atorvastatin 40mg daily'],
    lastVisit: '2025-04-30'
  },
  'P-00910': {
    id: 'P-00910',
    name: 'Daniel Osei',
    dob: '1990-02-09',
    gender: 'Male',
    healthCard: '7723-554-118-BD',
    ohip: 'Eligible',
    phone: '(647) 555-0133',
    address: '305 Roncesvalles Ave, Toronto, ON M6R 2M6',
    familyDoc: 'dr-mehta',
    pharmacy: 'Loblaw Pharmacy, Toronto',
    allergies: ['No known drug allergies'],
    conditions: ['Atypical nevus — referred to dermatology'],
    medications: [],
    lastVisit: '2026-06-02'
  },
  'P-00444': {
    id: 'P-00444',
    name: 'Robert Thompson',
    dob: '1955-09-30',
    gender: 'Male',
    healthCard: '3391-220-887-TF',
    ohip: 'Eligible',
    phone: '(905) 555-0161',
    address: '12 James St N, Hamilton, ON L8R 2J9',
    familyDoc: 'dr-okafor',
    pharmacy: 'Costco Pharmacy, Ancaster',
    allergies: ['No known drug allergies'],
    conditions: ['Atrial fibrillation', 'Hypertension'],
    medications: ['Warfarin (INR-adjusted)', 'Metoprolol 50mg BID'],
    lastVisit: '2026-05-19'
  },
  'P-00702': {
    id: 'P-00702',
    name: 'Rachel Thompson',
    dob: '1988-09-30',
    gender: 'Female',
    healthCard: '8810-334-905-WL',
    ohip: 'Eligible',
    phone: '(289) 555-0117',
    address: '64 Locke St S, Hamilton, ON L8P 4B4',
    familyDoc: 'dr-okafor',
    pharmacy: 'Shoppers Drug Mart #517, Hamilton',
    allergies: ['Codeine (nausea)'],
    conditions: ['Hypothyroidism'],
    medications: ['Levothyroxine 75mcg daily'],
    lastVisit: '2026-03-22'
  },
  'P-00388': {
    id: 'P-00388',
    name: 'Linda Park',
    dob: '1968-12-05',
    gender: 'Female',
    healthCard: '2204-661-339-LP',
    ohip: 'Eligible',
    phone: '(416) 555-0184',
    address: '210 Sheppard Ave E, North York, ON M2N 3B1',
    familyDoc: 'dr-okafor',
    pharmacy: 'Rexall #2901, North York',
    allergies: ['No known drug allergies'],
    conditions: ['Iron-deficiency anemia', 'Positive FIT — GI referral pending'],
    medications: ['Ferrous gluconate 300mg daily'],
    lastVisit: '2026-03-14'
  },
  'P-00611': {
    id: 'P-00611',
    name: 'Omar Haddad',
    dob: '1972-06-18',
    gender: 'Male',
    healthCard: '9015-778-204-OH',
    ohip: 'Eligible',
    phone: '(613) 555-0150',
    address: '375 Bank St, Ottawa, ON K2P 1Y3',
    familyDoc: 'dr-mehta',
    pharmacy: 'Walmart Pharmacy, Ottawa',
    allergies: ['No known drug allergies'],
    conditions: ['Type 2 diabetes (A1c 8.9%)', 'Obesity'],
    medications: ['Metformin 1000mg BID', 'Empagliflozin 10mg daily'],
    lastVisit: '2026-04-02'
  }
}
