# MedFlow AI ✚

**Intelligent clinical intake for Canadian clinics — an AI layer on top of OSCAR EMR.**

MedFlow AI receives incoming clinical communications (faxes, refill requests, lab
results, referrals, specialist reports) and turns unstructured documents into
actionable, triaged data — so clinic staff stop manually opening, reading, and
routing hundreds of communications a day.

> Built by **404_Team_Not_Found**.

LAUNCH: https://404-teamnot-found.github.io/MedFlowAI/

---

## 👥 Team — 404_Team_Not_Found

- **Fnu Gurneet Kaur**
- **Nazrin Huseynli**
- **Jahnavi Kasu**

---

## ✨ Features

### Intake & triage
- **AI extraction** — pulls patient name, DOB, health card, ordering provider,
  pharmacy, medications, and lab values out of each document, with a confidence
  score.
- **Safety-focused triage** — every document is classified into one of five
  severity categories:
  - 🔴 **Red** — urgent / critical (e.g. panic lab values)
  - 🟠 **Orange** — requires physician review
  - 🟡 **Yellow** — administrative clinical work
  - 🟢 **Green** — informational
  - ⚪ **Grey** — uncertain; flagged for manual review when AI confidence is low
- **Organized inbox** — faxes are auto-grouped by **document type** (🧪 Labs,
  📨 Referrals, 💊 Pharmacy, ✉️ Messages, 📋 Other) and sorted by **urgency**
  within each group, so the most critical items always rise to the top.
- **Duplicate detection** — re-sent faxes are flagged with a `DUPLICATE` tag and a
  banner that recommends deletion (one-click remove from the inbox).

### Working the queue
- **Task checklist** — check off a fax when handled; it leaves the "Incoming",
  "Urgent", and "Need review" counts and moves into a **Completed** folder
  (re-openable anytime).
- **Recommended actions** — context-aware suggestions per document (approve refill,
  escalate, order bloodwork, book follow-up). Actions can be **checked/unchecked**,
  **deleted**, or you can **add your own** custom action.
- **Continuity-of-care engine** — surfaces care gaps (unreviewed abnormal labs,
  incomplete referrals, overdue medication monitoring, unscheduled follow-ups) and
  lets you **check off / complete** each one.

### Patients & providers
- **Patient matching** — confident auto-attach, multiple-candidate selection, or a
  **Create New Patient Profile** workflow when there's no EMR match.
- **Clickable patient files** — open a full EMR chart (Ontario-accurate: OHIP
  health number + version code, Ontario area codes/addresses, allergies,
  conditions, medications, related faxes & care gaps).
- **Create / search patients** — add a new patient to the library from a fax, or
  **Search EMR** by name, health card, or chart number.
- **Doctor profiles** — view any provider's CPSO #, OHIP billing #, clinic, and
  roster; the signed-in physician's profile opens from the top-bar avatar.

### AI assistance
- **AI assistant ("Ask AI")** — a chat that can:
  - find **patients** and **doctors**,
  - extract **lab values / medications** from faxes by keyword,
  - **navigate** the app (jump to folders, open documents),
  - report **care gaps** and **duplicate** faxes,
  - hold **basic conversation** (greetings, help, thanks).
- **AI Referral Quality Checker** — referral documents get a 0–100 completeness
  score, a letter grade, and a 6-point checklist; an **Ask AI** button opens a chat
  pre-loaded with that referral's gaps and how to improve them.
- **"AI: What Changed"** — for lab reports, compares new results against the prior
  reading with trend arrows, % change, and a plain-language interpretation.

### Extras
- **Print** — print the original fax in a clean, document-only print view.
- **Intro tour** — a Canva-style onboarding walkthrough on first visit (replayable
  from the **🎓 Tour** button).
- **Transparency** — a **View Original Fax** button lets physicians verify the AI's
  interpretation against the source document.

---

## 🛠 Tech stack

**React 18** · **JavaScript (JSX)** · **Vite** · **CSS**

The MVP runs entirely on mock data (`src/mockData.js`) rather than a live OSCAR
integration. All interaction state (completed tasks, created patients, deleted
duplicates) is held in-memory and resets on reload — except the intro-tour
"seen" flag, which is stored in `localStorage`.

---

## 🚀 Getting started

```bash
npm install
npm run dev      # start dev server → https://404-teamnot-found.github.io/MedFlowAI/
npm run build    # production build → dist/
npm run preview  # preview the production build
```

Requires Node.js 18+.

---

## 📁 Project structure

```
medflow-ai/
├── index.html          # Vite entry point
├── src/
│   ├── main.jsx        # React root
│   ├── App.jsx         # All UI: inbox, detail, modals, chatbot, tour
│   ├── App.css         # Styles
│   └── mockData.js     # Faxes, triage categories, care gaps,
│                       #   Ontario patient library & provider directory
└── package.json
```

### Where things live in `App.jsx`
- **Inbox grouping & sorting** — `FAX_TYPES`, `faxTypeKey`, `Inbox`, `FaxItem`
- **Triage / extraction view** — `Detail`
- **What Changed** — `trend`, `WhatChanged`
- **Referral quality** — `assessReferral`, `ReferralQuality`
- **Duplicate detection** — `faxSignature`, `DUPLICATE_OF`
- **Patients / doctors** — `PatientModal`, `DoctorModal`, `NewPatientModal`, `EmrSearchModal`
- **AI assistant** — `aiAnswer`, `ChatBot`
- **Onboarding** — `IntroTour`
- **Print** — `printFax`

---

## 🧭 Try it out

1. Open the app and walk through the **intro tour** (or skip it).
2. Browse the grouped **inbox** — note the urgency ordering and the `DUPLICATE`
   tag on the re-sent potassium lab.
3. Open the **Critical Lab — Potassium 6.8** fax to see triage, extracted data,
   and **AI: What Changed**.
4. Open the **Cardiology Consult** or **Transfer of Care** referral to see the
   **AI Referral Quality Check**, then click **Ask AI about this referral's quality**.
5. Click a **patient match** to open their chart; on the **No EMR Match** fax try
   **Create New Patient Profile** and **Search EMR**.
6. Use **💬 Ask AI** to find a patient, look up "Dr. Patel", pull "potassium", or
   say "go to urgent folder".

---

> Demo / hackathon MVP. Not for clinical use. All patient data is fictional.

*Produced by 404_Team_Not_Found.*
