import { useState, useMemo, useRef, useEffect } from 'react'
import { FAXES, CATEGORIES, CARE_GAPS, PATIENTS, DOCTORS, CURRENT_DOCTOR_ID } from './mockData.js'

// ---------- lookup helpers ----------
const getPatient = (id) => PATIENTS[id] || null
const getDoctor = (id) => DOCTORS[id] || null
// Faxes that reference a given patient id (via their EMR match).
const faxesForPatient = (id) =>
  FAXES.filter((f) => f.match?.patientId === id || f.match?.candidates?.some((c) => c.patientId === id))
// Open care gaps for a patient.
const gapsForPatient = (id) => CARE_GAPS.filter((g) => g.patientId === id)
function findDoctorByText(q) {
  return Object.values(DOCTORS).find((d) => {
    const last = d.name.replace(/^Dr\.\s+/, '').split(' ').pop().toLowerCase()
    return q.includes(last) || q.includes(d.specialty.toLowerCase())
  })
}
function findPatientByText(q) {
  return Object.values(PATIENTS).find((p) =>
    p.name.toLowerCase().split(' ').some((part) => part.length > 2 && q.includes(part))
  )
}
// Search the EMR library by name, health card, or chart number.
function searchPatients(query) {
  const q = query.toLowerCase().trim()
  if (!q) return Object.values(PATIENTS)
  return Object.values(PATIENTS).filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.healthCard.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q)
  )
}

// Duplicate detection: a later fax sharing the same patient + doc type + key
// values/medications as an earlier one is flagged as a probable duplicate.
const faxSignature = (f) =>
  [
    f.extracted.patientName,
    f.docType,
    (f.extracted.values || []).map((v) => v.name + v.value).join(','),
    (f.extracted.medications || []).join(',')
  ]
    .join('|')
    .toLowerCase()

const DUPLICATE_OF = (() => {
  const seen = {}
  const out = {}
  for (const f of FAXES) {
    const sig = faxSignature(f)
    if (seen[sig]) out[f.id] = seen[sig]
    else seen[sig] = f.id
  }
  return out
})()

function nextPatientId() {
  const nums = Object.keys(PATIENTS)
    .map((k) => parseInt(k.replace(/\D/g, ''), 10))
    .filter((n) => !isNaN(n))
  return 'P-' + String(Math.max(0, ...nums) + 1).padStart(5, '0')
}

// Inbox streams: group by the kind of document, then sort each group by
// triage urgency.
const FAX_TYPE_ORDER = ['lab', 'referral', 'pharmacy', 'message', 'other']
const FAX_TYPES = {
  lab: { label: 'Labs', icon: '🧪', docs: ['Lab Result'] },
  referral: { label: 'Referrals', icon: '📨', docs: ['Specialist Report', 'Referral Update', 'Transfer of Care'] },
  pharmacy: { label: 'Pharmacy', icon: '💊', docs: ['Refill Request'] },
  message: { label: 'Messages', icon: '✉️', docs: ['Unclassified'] },
  other: { label: 'Other', icon: '📋', docs: [] }
}
const faxTypeKey = (f) => FAX_TYPE_ORDER.find((k) => FAX_TYPES[k].docs.includes(f.docType)) || 'other'
const isReferralFax = (f) => faxTypeKey(f) === 'referral'
const URGENCY_RANK = { red: 0, orange: 1, yellow: 2, green: 3, grey: 4 }

// Period-over-period trend for a lab value that carries a `prior` reading.
function trend(v) {
  const c = parseFloat(v.value)
  const p = parseFloat(v.prior.value)
  const num = !isNaN(c) && !isNaN(p)
  const d = num ? c - p : 0
  const arrow = !num ? '→' : d > 0 ? '↑' : d < 0 ? '↓' : '→'
  const tone = v.flag?.includes('CRITICAL')
    ? 'crit'
    : v.flag && v.flag !== 'normal' && v.flag !== ''
    ? 'warn'
    : 'ok'
  const pct = num && p !== 0 ? Math.round((d / p) * 100) : null
  const mag = num ? `${d > 0 ? '+' : ''}${Math.abs(d) % 1 === 0 ? d : d.toFixed(1)}` : ''
  const date = fmtDate(v.prior.date)
  let note
  if (!num) {
    note = `Updated since ${date}.`
  } else {
    const word = d > 0 ? 'higher' : d < 0 ? 'lower' : 'unchanged'
    note = `${mag}${pct !== null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''} ${word} than ${v.prior.value} on ${date}`
    if (tone === 'crit') note += ' — now critical.'
    else if (tone === 'warn') note += ` — now ${v.flag.toLowerCase()}.`
    else note += ' — back within range.'
  }
  return { arrow, tone, note }
}

// Referral-quality scoring: a 6-point completeness check on the document.
const REFERRAL_FIXES = {
  'Patient identifiers (name, DOB, health card)': 'Confirm full name, DOB and a valid OHIP health number are present.',
  'Referring / ordering provider named': 'Add the referring provider name, CPSO # and callback fax.',
  'Reason for referral / clinical question stated': 'State a clear clinical question and the specific reason for referral.',
  'Relevant investigations attached': 'Attach pertinent labs/imaging results supporting the referral.',
  'Current medications listed': 'Include an up-to-date medication list.',
  'Follow-up / next step specified': 'Specify the requested follow-up, timeframe or booking.'
}
function assessReferral(fax) {
  const ex = fax.extracted
  const checks = [
    { label: 'Patient identifiers (name, DOB, health card)', ok: !!(ex.patientName && ex.dob && ex.healthCard) },
    { label: 'Referring / ordering provider named', ok: !!ex.orderingProvider },
    { label: 'Reason for referral / clinical question stated', ok: (fax.aiSummary || '').length > 40 },
    { label: 'Relevant investigations attached', ok: (ex.values || []).length > 0 },
    { label: 'Current medications listed', ok: (ex.medications || []).length > 0 },
    { label: 'Follow-up / next step specified', ok: (fax.actions || []).some((a) => /follow|book|schedule|echo|repeat|arrange/i.test(a.label)) }
  ]
  const passed = checks.filter((c) => c.ok).length
  const score = Math.round((passed / checks.length) * 100)
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D'
  const suggestions = checks.filter((c) => !c.ok).map((c) => REFERRAL_FIXES[c.label])
  return { checks, passed, total: checks.length, score, grade, suggestions }
}

// ---------- small helpers ----------
function timeAgo(iso) {
  const d = new Date(iso)
  return d.toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' })
}
function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-CA', {
    year: 'numeric', month: 'short', day: 'numeric'
  })
}
const escapeHtml = (s) =>
  String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]))

// Print the original fax in a clean print window (just the document, no UI).
function printFax(fax) {
  const w = window.open('', '_blank', 'width=720,height=900')
  if (!w) {
    alert('Pop-up blocked — allow pop-ups to print the fax.')
    return
  }
  w.document.write(
    `<!doctype html><html><head><title>${escapeHtml(fax.title)}</title><style>` +
      "body{font-family:'Courier New',monospace;padding:36px;color:#111;}" +
      'h1{font-family:-apple-system,system-ui,sans-serif;font-size:16px;margin:0 0 4px;}' +
      '.meta{font-family:-apple-system,system-ui,sans-serif;font-size:12px;color:#555;border-bottom:1px solid #ccc;padding-bottom:14px;margin-bottom:18px;}' +
      'pre{white-space:pre-wrap;font-size:13px;line-height:1.55;margin:0;}' +
      '.foot{margin-top:28px;font-family:-apple-system,system-ui,sans-serif;font-size:10px;color:#999;}' +
      '</style></head><body>' +
      `<h1>${escapeHtml(fax.title)}</h1>` +
      `<div class="meta">${escapeHtml(fax.sender)} · ${escapeHtml(fax.docType)} · received ${escapeHtml(timeAgo(fax.receivedAt))}</div>` +
      `<pre>${escapeHtml(fax.original)}</pre>` +
      '<div class="foot">Printed from MedFlow AI — verify against the source document.</div>' +
      '</body></html>'
  )
  w.document.close()
  w.focus()
  w.print()
}
function ConfidenceBar({ value }) {
  const pct = Math.round(value * 100)
  const tone = pct >= 85 ? '#16a34a' : pct >= 60 ? '#ca8a04' : '#dc2626'
  return (
    <div className="conf">
      <div className="conf-track">
        <div className="conf-fill" style={{ width: `${pct}%`, background: tone }} />
      </div>
      <span className="conf-pct" style={{ color: tone }}>{pct}%</span>
    </div>
  )
}
function Pill({ cat }) {
  const c = CATEGORIES[cat]
  return (
    <span className="pill" style={{ color: c.color, background: c.bg, borderColor: c.color }}>
      <span className="pill-dot" style={{ background: c.color }} />
      {c.short}
    </span>
  )
}

function FaxItem({ fx, selectedId, onSelect, onToggleDone, doneIds }) {
  const c = CATEGORIES[fx.category]
  const done = doneIds.has(fx.id)
  return (
    <div
      className={`fax-item ${selectedId === fx.id ? 'selected' : ''} ${done ? 'done' : ''}`}
      onClick={() => onSelect(fx.id)}
    >
      <span className="fax-stripe" style={{ background: c.color }} />
      <input
        type="checkbox"
        className="fax-check"
        checked={done}
        title={done ? 'Mark as not done' : 'Mark task as done'}
        onClick={(e) => e.stopPropagation()}
        onChange={() => onToggleDone(fx.id)}
      />
      <div className="fax-item-body">
        <div className="fax-item-top">
          <Pill cat={fx.category} />
          <span className="fax-time">
            {DUPLICATE_OF[fx.id] && <span className="dup-tag">DUPLICATE</span>}
            {done ? 'Done' : timeAgo(fx.receivedAt)}
          </span>
        </div>
        <div className="fax-item-title">{fx.title}</div>
        <div className="fax-item-sub">
          <span>{fx.sender}</span>
        </div>
        <div className="fax-item-foot">
          <span className="doc-type">{fx.docType}</span>
          <span className="mini-conf">AI {Math.round(fx.confidence * 100)}%</span>
        </div>
      </div>
    </div>
  )
}

// ---------- inbox sidebar ----------
function Inbox({ faxes, selectedId, onSelect, filter, setFilter, counts, doneIds, onToggleDone, openCount }) {
  const filters = ['all', ...Object.keys(CATEGORIES), 'completed']
  return (
    <aside className="inbox">
      <div className="inbox-head">
        <h2>Inbox</h2>
        <span className="inbox-count">
          {filter === 'completed' ? `${counts.completed || 0} completed` : `${openCount} open`}
        </span>
      </div>
      <div className="filters">
        {filters.map((f) => {
          const active = filter === f
          const c = CATEGORIES[f]
          const label = f === 'all' ? 'All' : f === 'completed' ? '✓ Completed' : c.short
          return (
            <button
              key={f}
              className={`filter-chip ${active ? 'active' : ''} ${f === 'completed' ? 'completed' : ''}`}
              style={active && c ? { borderColor: c.color, color: c.color } : undefined}
              onClick={() => setFilter(f)}
            >
              {label}
              <span className="filter-num">{counts[f] || 0}</span>
            </button>
          )
        })}
      </div>
      <div className="inbox-list">
        {(() => {
          // Group by document type, then sort each group by triage urgency
          // (red → grey), priority, and finally arrival time.
          const groups = FAX_TYPE_ORDER.map((k) => ({
            key: k,
            ...FAX_TYPES[k],
            items: faxes
              .filter((f) => faxTypeKey(f) === k)
              .sort(
                (a, b) =>
                  (doneIds.has(a.id) ? 1 : 0) - (doneIds.has(b.id) ? 1 : 0) ||
                  URGENCY_RANK[a.category] - URGENCY_RANK[b.category] ||
                  (a.priority || 9) - (b.priority || 9) ||
                  a.receivedAt.localeCompare(b.receivedAt)
              )
          })).filter((g) => g.items.length)

          if (!groups.length) return <div className="empty">No documents in this view.</div>
          return groups.map((g) => (
            <div key={g.key} className="fax-group">
              <div className="fax-group-head">
                <span>{g.icon} {g.label}</span>
                <span className="fax-group-num">{g.items.length}</span>
              </div>
              {g.items.map((fx) => (
                <FaxItem
                  key={fx.id}
                  fx={fx}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  onToggleDone={onToggleDone}
                  doneIds={doneIds}
                />
              ))}
            </div>
          ))
        })()}
      </div>
    </aside>
  )
}

// ---------- patient matching block ----------
function MatchPanel({ match, onOpenPatient }) {
  if (match.status === 'matched') {
    const p = match.patient
    const famDoc = getDoctor(getPatient(match.patientId)?.familyDoc)
    return (
      <button className="match-card matched clickable" onClick={() => onOpenPatient(match.patientId)}>
        <div className="match-head">
          <span className="match-badge ok">✓ Confident match</span>
          <span className="match-conf">{Math.round(match.confidence * 100)}% · {match.patientId}</span>
        </div>
        <div className="patient-grid">
          <div><label>Patient</label><span>{p.name}</span></div>
          <div><label>DOB</label><span>{fmtDate(p.dob)}</span></div>
          <div><label>Health Card</label><span>{p.healthCard}</span></div>
          <div><label>Phone</label><span>{p.phone}</span></div>
          <div><label>Family MD</label><span>{famDoc ? famDoc.name : p.familyDoc}</span></div>
        </div>
        <p className="match-note open-link">→ Open full patient file</p>
      </button>
    )
  }
  if (match.status === 'multiple') {
    return (
      <div className="match-card multiple">
        <div className="match-head">
          <span className="match-badge warn">⚠ {match.candidates.length} possible matches</span>
          <span className="match-conf">Staff selection required</span>
        </div>
        {match.candidates.map((c) => (
          <button key={c.patientId} className="candidate clickable" onClick={() => onOpenPatient(c.patientId)}>
            <div className="candidate-body">
              <strong>{c.name}</strong>
              <span>DOB {fmtDate(c.dob)} · {c.healthCard} · {c.patientId}</span>
            </div>
            <span className="candidate-open">View →</span>
          </button>
        ))}
      </div>
    )
  }
  // none
  const pf = match.prefill
  return (
    <div className="match-card none">
      <div className="match-head">
        <span className="match-badge none">✕ No EMR match</span>
        <span className="match-conf">New patient candidate</span>
      </div>
      <p className="match-note">MedFlow pre-filled a profile from the fax:</p>
      <div className="patient-grid">
        <div><label>Name</label><span>{pf.name}</span></div>
        <div><label>DOB</label><span>{fmtDate(pf.dob)}</span></div>
        <div><label>Health Card</label><span>{pf.healthCard}</span></div>
        <div><label>Phone</label><span>{pf.phone}</span></div>
        <div><label>Pharmacy</label><span>{pf.pharmacy}</span></div>
      </div>
    </div>
  )
}

// ---------- lab trend ("what changed") ----------
function WhatChanged({ values }) {
  const changed = values.filter((v) => v.prior)
  if (!changed.length) return null
  return (
    <Card title="AI: What Changed">
      <p className="wc-intro">Compared against the most recent prior result on file.</p>
      <div className="wc-list">
        {changed.map((v) => {
          const t = trend(v)
          return (
            <div key={v.name} className={`wc-row ${t.tone}`}>
              <div className="wc-name">{v.name}</div>
              <div className="wc-vals">
                <span className="wc-prior">{v.prior.value}{v.unit ? ' ' + v.unit : ''}</span>
                <span className="wc-arrow">{t.arrow}</span>
                <span className="wc-cur">{v.value}{v.unit ? ' ' + v.unit : ''}</span>
              </div>
              <div className="wc-note">{t.note}</div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ---------- referral quality checker ----------
function ReferralQuality({ fax, onDiscuss }) {
  const q = assessReferral(fax)
  const tone = q.grade === 'A' ? 'ok' : q.grade === 'B' ? 'ok' : q.grade === 'C' ? 'warn' : 'bad'
  return (
    <Card title="AI Referral Quality Check">
      <div className="rq-top">
        <div className={`rq-score ${tone}`}>
          <span className="rq-num">{q.score}</span>
          <span className="rq-grade">Grade {q.grade}</span>
        </div>
        <div className="rq-meta">
          <strong>{q.passed} of {q.total} completeness checks passed</strong>
          <span>MedFlow reviews accuracy &amp; proficiency before this referral is actioned.</span>
        </div>
      </div>
      <ul className="rq-checks">
        {q.checks.map((c) => (
          <li key={c.label} className={c.ok ? 'pass' : 'fail'}>
            <span className="rq-mark">{c.ok ? '✓' : '✕'}</span>{c.label}
          </li>
        ))}
      </ul>
      <button className="rq-ask" onClick={() => onDiscuss(fax)}>💬 Ask AI about this referral’s quality</button>
    </Card>
  )
}

// ---------- main detail view ----------
function Detail({ fax, onViewOriginal, onAction, actioned, done, onToggleDone, customActions, removedActions, onAddAction, onRemoveAction, onOpenPatient, duplicateOf, onDeleteFax, onCreatePatient, onSearchEmr, onDiscussReferral }) {
  const c = CATEGORIES[fax.category]
  const ex = fax.extracted
  return (
    <section className={`detail ${done ? 'done' : ''}`}>
      {duplicateOf && (
        <div className="dup-banner">
          <span>
            ⚠ <strong>Probable duplicate.</strong> This looks like a re-send of an earlier fax
            ({duplicateOf.title} · {duplicateOf.sender} · received {timeAgo(duplicateOf.receivedAt)}).
            MedFlow recommends deleting this copy.
          </span>
          <button className="dup-del" onClick={onDeleteFax}>🗑 Delete duplicate</button>
        </div>
      )}
      <div className="detail-banner" style={{ borderColor: c.color, background: c.bg }}>
        <div>
          <div className="banner-cat" style={{ color: c.color }}>
            <span className="pill-dot" style={{ background: c.color }} /> {c.label}
            {done && <span className="done-badge">✓ Done</span>}
          </div>
          <h1>{fax.title}</h1>
          <div className="banner-meta">
            {fax.sender} · {fax.senderType} · received {timeAgo(fax.receivedAt)}
          </div>
        </div>
        <div className="banner-actions">
          <button className="btn-ghost" onClick={onViewOriginal}>📄 View Original Fax</button>
          <button className="btn-ghost" onClick={() => printFax(fax)}>🖨 Print Fax</button>
          <button className={`btn-done ${done ? 'is-done' : ''}`} onClick={onToggleDone}>
            {done ? '↩ Reopen task' : '✓ Mark as done'}
          </button>
        </div>
      </div>

      <div className="detail-cols">
        <div className="col-main">
          <Card title="AI Triage Summary" right={<ConfidenceBar value={fax.confidence} />}>
            <p className="summary">{fax.aiSummary}</p>
            {fax.flags.length > 0 && (
              <div className="flags">
                {fax.flags.map((f) => <span key={f} className="flag">⚑ {f}</span>)}
              </div>
            )}
            <p className="cat-desc">{c.desc}</p>
          </Card>

          <Card title="Extracted Information">
            <div className="extract-grid">
              <Field label="Patient" value={ex.patientName} />
              <Field label="DOB" value={fmtDate(ex.dob)} />
              <Field label="Health Card" value={ex.healthCard || '— not detected —'} muted={!ex.healthCard} />
              <Field label="Provider" value={ex.orderingProvider || '—'} />
              <Field label="Pharmacy" value={ex.pharmacy || '—'} />
              <Field label="Document Type" value={fax.docType} />
            </div>
            {ex.values.length > 0 && (
              <table className="lab-table">
                <thead><tr><th>Test</th><th>Result</th><th>Range</th><th>Flag</th></tr></thead>
                <tbody>
                  {ex.values.map((v) => (
                    <tr key={v.name} className={v.flag && v.flag !== '' ? 'abn' : ''}>
                      <td>{v.name}</td>
                      <td><strong>{v.value} {v.unit}</strong></td>
                      <td className="range">{v.range}</td>
                      <td><span className={`labflag ${v.flag?.includes('CRITICAL') ? 'crit' : ''}`}>{v.flag || 'normal'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {ex.medications.length > 0 && (
              <div className="meds">
                <label>Medications detected</label>
                <ul>{ex.medications.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}
          </Card>

          <WhatChanged values={ex.values} />
          {isReferralFax(fax) && <ReferralQuality fax={fax} onDiscuss={onDiscussReferral} />}
        </div>

        <div className="col-side">
          <Card title="Patient Matching">
            <MatchPanel match={fax.match} onOpenPatient={onOpenPatient} />
          </Card>

          <Card title="Recommended Actions">
            <div className="actions">
              {[
                ...fax.actions.map((a) => ({ ...a, custom: false })),
                ...customActions.map((label) => ({ label, type: 'default', custom: true }))
              ]
                .filter((a) => !removedActions.includes(a.label))
                .map((a) => {
                  const checked = actioned.includes(a.label)
                  // These two open a workflow modal instead of a simple check.
                  const opener =
                    a.kind === 'create' ? onCreatePatient : a.kind === 'search' ? onSearchEmr : null
                  return (
                    <div key={a.label} className={`act-row ${checked ? 'done' : ''}`}>
                      <button
                        className={`act ${a.type === 'primary' ? 'primary' : ''} ${a.custom ? 'custom' : ''} ${checked ? 'done' : ''}`}
                        onClick={() => (opener ? opener() : onAction(a.label))}
                        title={opener ? 'Open' : checked ? 'Click to uncheck' : 'Click to mark done'}
                      >
                        <span className="act-box">{opener ? '→' : checked ? '✓' : a.custom ? '✎' : ''}</span>
                        {a.label}
                      </button>
                      <button
                        className="act-del"
                        title="Delete this action"
                        onClick={() => onRemoveAction(a.label, a.custom)}
                      >
                        ✕
                      </button>
                    </div>
                  )
                })}
            </div>
            <AddActionForm key={fax.id} onAdd={onAddAction} />
            <p className="act-note">Actions write back to OSCAR EMR in production.</p>
          </Card>
        </div>
      </div>
    </section>
  )
}

function Card({ title, right, children }) {
  return (
    <div className="card">
      <div className="card-head">
        <h3>{title}</h3>
        {right}
      </div>
      <div className="card-body">{children}</div>
    </div>
  )
}
function Field({ label, value, muted }) {
  return (
    <div className="field">
      <label>{label}</label>
      <span className={muted ? 'muted' : ''}>{value}</span>
    </div>
  )
}

// ---------- add a custom recommended action ----------
function AddActionForm({ onAdd }) {
  const [text, setText] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    onAdd(v)
    setText('')
  }
  return (
    <form className="add-action" onSubmit={submit}>
      <input
        type="text"
        value={text}
        placeholder="Add your own action…"
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" disabled={!text.trim()}>+ Add</button>
    </form>
  )
}

// ---------- AI assistant (reads the local mock data) ----------
function fmtFaxAnswer(f) {
  const ex = f.extracted
  const cat = CATEGORIES[f.category]
  const lines = [
    f.title,
    `Patient: ${ex.patientName} · DOB ${fmtDate(ex.dob)}`,
    `Triage: ${cat.label} · AI confidence ${Math.round(f.confidence * 100)}%`
  ]
  if (ex.healthCard) lines.push(`Health card: ${ex.healthCard}`)
  if (ex.values?.length) {
    lines.push(
      'Results: ' +
        ex.values
          .map((v) => `${v.name} ${v.value}${v.unit ? ' ' + v.unit : ''}${v.flag ? ` (${v.flag})` : ''}`)
          .join('; ')
    )
  }
  if (ex.medications?.length) lines.push('Medications: ' + ex.medications.join('; '))
  lines.push('Summary: ' + f.aiSummary)
  if (f.actions?.length) lines.push('Recommended: ' + f.actions.map((a) => a.label).join(' · '))
  return lines.join('\n')
}

function searchFaxes(query) {
  const words = (query.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 2)
  return FAXES.map((f) => {
    const ex = f.extracted
    const blob = [
      f.title, f.sender, f.docType, f.category, CATEGORIES[f.category].label,
      f.aiSummary, ex.patientName, ...(ex.medications || []),
      ...(ex.values || []).map((v) => v.name), ...f.flags
    ].join(' ').toLowerCase()
    const score = words.reduce((s, w) => (blob.includes(w) ? s + 1 : s), 0)
    return { f, score }
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.f)
}

function fmtDoctor(d) {
  return [
    `${d.name} — ${d.specialty}`,
    `${d.credentials} · CPSO #${d.cpso} · Billing #${d.billing}`,
    d.clinic,
    d.address,
    `Phone ${d.phone} · Fax ${d.fax}`,
    d.panelSize != null ? `Roster: ${d.panelSize} patients` : null
  ].filter(Boolean).join('\n')
}

function fmtPatient(p) {
  const fam = getDoctor(p.familyDoc)
  return [
    `${p.name} (${p.id})`,
    `DOB ${fmtDate(p.dob)} · ${p.gender}`,
    `OHIP ${p.healthCard} (${p.ohip})`,
    `Phone ${p.phone}`,
    `Address ${p.address}`,
    `Family MD: ${fam ? fam.name : p.familyDoc}`,
    p.conditions.length ? `Conditions: ${p.conditions.join('; ')}` : null,
    p.medications.length ? `Medications: ${p.medications.join('; ')}` : null,
    p.allergies.length ? `Allergies: ${p.allergies.join('; ')}` : null
  ].filter(Boolean).join('\n')
}

// Detect clinical keywords (lab names, medications) and pull the matching
// data points straight out of the faxes.
function extractByKeyword(q) {
  const lines = []
  const faxIds = new Set()
  for (const f of FAXES) {
    const ex = f.extracted
    for (const v of ex.values || []) {
      if (q.includes(v.name.toLowerCase())) {
        lines.push(`${v.name}: ${v.value}${v.unit ? ' ' + v.unit : ''} — ${ex.patientName} (${v.flag || 'normal'})`)
        faxIds.add(f.id)
      }
    }
    for (const m of ex.medications || []) {
      const base = (m.toLowerCase().match(/[a-z]{4,}/) || [''])[0]
      if (base && q.includes(base)) {
        lines.push(`${m} — ${ex.patientName}`)
        faxIds.add(f.id)
      }
    }
  }
  return { lines, faxIds: [...faxIds] }
}

const FOLDERS = [
  { re: /(urgent|critical|panic)/, id: 'red', label: 'Urgent' },
  { re: /review/, id: 'orange', label: 'Physician Review' },
  { re: /admin/, id: 'yellow', label: 'Administrative' },
  { re: /(informational|info folder)/, id: 'green', label: 'Informational' },
  { re: /(uncertain|manual)/, id: 'grey', label: 'Uncertain' },
  { re: /(completed|finished|done folder)/, id: 'completed', label: 'Completed' },
  { re: /(all faxes|inbox|everything)/, id: 'all', label: 'All' }
]

const CAPABILITIES =
  "Here's what I can do:\n" +
  '• Find a patient — "find Margaret Chen"\n' +
  '• Look up a doctor — "Dr. Patel" or "cardiology"\n' +
  '• Pull lab values or meds from a fax — "potassium", "warfarin"\n' +
  '• Navigate the inbox — "go to urgent folder", "show completed"\n' +
  '• Surface care gaps or duplicate faxes'

function aiAnswer(query) {
  const q = query.toLowerCase().trim()
  if (!q) {
    return { text: 'Ask me to find a patient, look up a doctor, pull a lab value, or jump to a folder.' }
  }

  // Basic conversational skills
  if (/^(hi|hey|hello|hiya|yo|good (morning|afternoon|evening)|greetings)\b/.test(q)) {
    return { text: 'Hi Dr. Okafor 👋 — how can I help with the inbox today?\n\n' + CAPABILITIES }
  }
  if (/\b(thanks|thank you|thx|ty|appreciate|cheers)\b/.test(q)) {
    return { text: "You're welcome! Anything else I can pull up?" }
  }
  if (/\b(how are you|how's it going|how are things|you good)\b/.test(q)) {
    return { text: "I'm running smoothly and ready to help. What do you need?" }
  }
  if (/(who are you|what are you|what can you do|help me|^help$|your capabilities|how do you work)/.test(q)) {
    return { text: CAPABILITIES }
  }
  if (/\b(bye|goodbye|see you|see ya|that's all|that is all|nothing else|we're done)\b/.test(q)) {
    return { text: 'Take care! Close this panel whenever you like. 👋' }
  }

  // Duplicate faxes
  if (/(duplicate|duplicates|repeat fax|re-?sent|same fax)/.test(q)) {
    const dups = Object.keys(DUPLICATE_OF)
    if (!dups.length) return { text: 'No duplicate faxes are currently flagged.' }
    return {
      text:
        'Flagged possible duplicates (MedFlow recommends deleting the copy):\n\n' +
        dups
          .map((id) => {
            const f = FAXES.find((x) => x.id === id)
            const orig = FAXES.find((x) => x.id === DUPLICATE_OF[id])
            return `• ${f.title} (${f.extracted.patientName}) — duplicate of the ${timeAgo(orig.receivedAt)} copy`
          })
          .join('\n'),
      links: dups.map((id) => {
        const f = FAXES.find((x) => x.id === id)
        return { type: 'fax', id, label: `Review duplicate: ${f.title}` }
      })
    }
  }

  // Care gaps
  if (/(care gap|continuity)/.test(q)) {
    return {
      text:
        'Open continuity-of-care gaps:\n\n' +
        CARE_GAPS.map((g) => `• ${g.type} — ${g.patient} (${g.age})\n  ${g.detail}`).join('\n\n'),
      links: [{ type: 'caregaps', label: 'Show care-gap panel' }]
    }
  }

  // Navigation across the app
  const navVerb = /(go to|take me|show me|open the|navigate|switch to|filter|jump to|bring up)/.test(q)
  if (navVerb) {
    const hit = FOLDERS.find((f) => f.re.test(q))
    if (hit) {
      return {
        text: `Opening the ${hit.label} folder for you.`,
        links: [{ type: 'filter', id: hit.id, label: `Go to ${hit.label}` }]
      }
    }
  }

  // Doctor lookup
  const wantsDoc = /(doctor|\bdr\b|dr\.|physician|cardiolog|dermatolog|gastro|specialist|cpso)/.test(q)
  const doc = findDoctorByText(q)
  if (doc && (wantsDoc || !findPatientByText(q))) {
    return {
      text: fmtDoctor(doc),
      links: [{ type: 'doctor', id: doc.id, label: `Open ${doc.name}'s profile` }]
    }
  }

  // Patient lookup
  const pat = findPatientByText(q)
  if (pat) {
    const links = [{ type: 'patient', id: pat.id, label: `Open ${pat.name}'s file` }]
    for (const f of faxesForPatient(pat.id)) {
      links.push({ type: 'fax', id: f.id, label: `View: ${f.title}` })
    }
    return { text: fmtPatient(pat), links }
  }

  // Keyword extraction (lab values, medications)
  const ext = extractByKeyword(q)
  if (ext.lines.length) {
    return {
      text: 'Pulled from the faxes:\n\n' + ext.lines.join('\n'),
      links: ext.faxIds.map((id) => {
        const f = FAXES.find((x) => x.id === id)
        return { type: 'fax', id, label: `View: ${f.title}` }
      })
    }
  }

  // Referral quality
  if (/(referral|quality|proficien|improve|incomplete|complete)/.test(q)) {
    const refs = FAXES.filter(isReferralFax)
    if (refs.length) {
      const scored = refs.map((f) => ({ f, q: assessReferral(f) })).sort((a, b) => a.q.score - b.q.score)
      const lines = scored.map(({ f, q }) => `• ${f.title} — ${q.score}/100 (Grade ${q.grade}, ${q.passed}/${q.total} checks)`)
      const weakest = scored[0]
      const tips = weakest.q.suggestions.length
        ? '\n\nTo improve "' + weakest.f.title + '":\n' + weakest.q.suggestions.map((s) => `- ${s}`).join('\n')
        : '\n\nAll referral documents pass every completeness check. 🎉'
      return {
        text: 'Referral quality across the inbox:\n\n' + lines.join('\n') + tips,
        links: scored.map(({ f }) => ({ type: 'fax', id: f.id, label: `Open: ${f.title}` }))
      }
    }
  }

  // Urgent shortcut
  if (/(urgent|critical|emergenc|panic|abnormal)/.test(q)) {
    const reds = FAXES.filter((f) => f.category === 'red')
    if (reds.length) {
      return {
        text: 'Urgent / critical items:\n\n' + reds.map(fmtFaxAnswer).join('\n\n———\n\n'),
        links: reds.map((f) => ({ type: 'fax', id: f.id, label: `Open: ${f.title}` }))
      }
    }
  }

  // Fax full-text fallback
  const hits = searchFaxes(query)
  if (!hits.length) {
    return {
      text:
        "I couldn't find that. Try a patient name (\"Margaret Chen\"), a doctor (\"Dr. Patel\"), " +
        'a lab value ("potassium"), a medication, or "go to urgent folder".'
    }
  }
  let out = fmtFaxAnswer(hits[0])
  if (hits.length > 1) {
    out += '\n\nOther matches: ' + hits.slice(1, 4).map((f) => f.extracted.patientName).join(', ')
  }
  return { text: out, links: hits.slice(0, 4).map((f) => ({ type: 'fax', id: f.id, label: `Open: ${f.title}` })) }
}

function ChatBot({ onClose, onLink, seed }) {
  const [messages, setMessages] = useState([
    {
      role: 'ai',
      text:
        "Hi! I'm the MedFlow assistant. I can find patients or doctors, pull lab values & meds from a fax, " +
        'or navigate the inbox for you. Try the chips below or just ask.'
    },
    ...(seed ? [seed] : [])
  ])
  const [input, setInput] = useState('')
  const endRef = useRef(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const ask = (q) => {
    const text = q.trim()
    if (!text) return
    const res = aiAnswer(text)
    setMessages((m) => [...m, { role: 'user', text }, { role: 'ai', text: res.text, links: res.links }])
    setInput('')
  }
  const suggestions = ['Find Margaret Chen', 'Dr. Patel', 'Potassium result', 'Go to urgent folder', 'Show care gaps']

  return (
    <div className="chat-overlay" onClick={onClose}>
      <div className="chat-panel" onClick={(e) => e.stopPropagation()}>
        <div className="chat-head">
          <div>
            <strong>💬 MedFlow Assistant</strong>
            <span>Searches patients, doctors, faxes &amp; navigates the app</span>
          </div>
          <button className="modal-x" onClick={onClose}>✕</button>
        </div>
        <div className="chat-body">
          {messages.map((m, i) => (
            <div key={i} className={`chat-msg ${m.role}`}>
              <div className="chat-text">{m.text}</div>
              {m.links?.length > 0 && (
                <div className="chat-links">
                  {m.links.map((l, j) => (
                    <button key={j} className="chat-link" onClick={() => onLink(l)}>{l.label}</button>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <div className="chat-suggest">
          {suggestions.map((s) => (
            <button key={s} onClick={() => ask(s)}>{s}</button>
          ))}
        </div>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask(input) }}>
          <input
            value={input}
            placeholder="Search a patient, doctor, lab value…"
            autoFocus
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit">Send</button>
        </form>
        <p className="chat-note">Demo assistant — reads the local mock data, not a live EMR.</p>
      </div>
    </div>
  )
}

// ---------- continuity-of-care drawer ----------
function CareGaps({ doneGaps, onToggleGap, onOpenPatient }) {
  const openCount = CARE_GAPS.filter((g) => !doneGaps.has(g.id)).length
  const sorted = [...CARE_GAPS].sort(
    (a, b) => (doneGaps.has(a.id) ? 1 : 0) - (doneGaps.has(b.id) ? 1 : 0)
  )
  return (
    <div className="care-gaps">
      <div className="card-head">
        <h3>Continuity of Care — Open Gaps</h3>
        <span className="gap-total">{openCount} open</span>
      </div>
      <div className="gap-list">
        {sorted.map((g) => {
          const done = doneGaps.has(g.id)
          return (
            <div key={g.id} className={`gap ${g.severity} ${done ? 'done' : ''}`}>
              <input
                type="checkbox"
                className="gap-check"
                checked={done}
                title={done ? 'Reopen care gap' : 'Mark care gap complete'}
                onChange={() => onToggleGap(g.id)}
              />
              <span className="gap-sev" />
              <div className="gap-body">
                <div className="gap-top"><strong>{g.type}</strong><span className="gap-age">{done ? '✓ Completed' : g.age}</span></div>
                <div className="gap-detail">{g.detail}</div>
                <button className="gap-pt link" onClick={() => onOpenPatient(g.patientId)}>
                  {g.patient} · {g.patientId} →
                </button>
              </div>
            </div>
          )
        })}
        {openCount === 0 && <div className="empty">All care gaps closed. 🎉</div>}
      </div>
    </div>
  )
}

// ---------- patient file modal ----------
function PatientModal({ patientId, onClose, onOpenDoctor, onOpenFax }) {
  const p = getPatient(patientId)
  if (!p) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-head">
            <div><h3>Patient not in EMR</h3><span>No chart on file for this document</span></div>
            <button className="modal-x" onClick={onClose}>✕</button>
          </div>
          <div className="patient-modal-body">
            <p className="muted">This fax did not match an existing patient. Use “Create New Patient Profile” on the document to add them.</p>
          </div>
        </div>
      </div>
    )
  }
  const fam = getDoctor(p.familyDoc)
  const relatedFaxes = faxesForPatient(p.id)
  const relatedGaps = gapsForPatient(p.id)
  const age = new Date('2026-06-20T00:00:00').getFullYear() - new Date(p.dob + 'T00:00:00').getFullYear()
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal patient-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{p.name}</h3>
            <span>{p.id} · {p.gender} · {age} yrs · DOB {fmtDate(p.dob)}</span>
          </div>
          <button className="modal-x" onClick={onClose}>✕</button>
        </div>
        <div className="patient-modal-body">
          <div className="pm-grid">
            <Field label="Health Card (OHIP)" value={p.healthCard} />
            <Field label="OHIP Status" value={p.ohip} />
            <Field label="Phone" value={p.phone} />
            <Field label="Address" value={p.address} />
            <Field label="Pharmacy" value={p.pharmacy} />
            <div className="field">
              <label>Family Physician</label>
              {fam ? (
                <button className="inline-link" onClick={() => onOpenDoctor(fam.id)}>{fam.name} →</button>
              ) : (
                <span>{p.familyDoc}</span>
              )}
            </div>
          </div>

          <div className="pm-section">
            <h4>Allergies</h4>
            <div className="chip-row">
              {p.allergies.map((a) => <span key={a} className="chip warn">{a}</span>)}
            </div>
          </div>
          <div className="pm-section">
            <h4>Active Conditions</h4>
            <div className="chip-row">
              {p.conditions.length ? p.conditions.map((c) => <span key={c} className="chip">{c}</span>) : <span className="muted">None recorded</span>}
            </div>
          </div>
          <div className="pm-section">
            <h4>Medications</h4>
            {p.medications.length ? (
              <ul className="pm-list">{p.medications.map((m) => <li key={m}>{m}</li>)}</ul>
            ) : <span className="muted">None recorded</span>}
          </div>

          {relatedGaps.length > 0 && (
            <div className="pm-section">
              <h4>Open Care Gaps</h4>
              <ul className="pm-list">{relatedGaps.map((g) => <li key={g.id}>{g.type} — {g.detail}</li>)}</ul>
            </div>
          )}
          {relatedFaxes.length > 0 && (
            <div className="pm-section">
              <h4>Documents in Inbox</h4>
              <div className="pm-fax-list">
                {relatedFaxes.map((f) => (
                  <button key={f.id} className="pm-fax" onClick={() => onOpenFax(f.id)}>
                    <span>{f.title}</span>
                    <span className="pm-fax-sub">{f.docType} · {f.sender} →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="pm-foot muted">Last visit {fmtDate(p.lastVisit)} · Read-only demo record.</p>
        </div>
      </div>
    </div>
  )
}

// ---------- doctor profile modal ----------
function DoctorModal({ doctorId, onClose, isCurrent }) {
  const d = getDoctor(doctorId)
  if (!d) return null
  const panel = Object.values(PATIENTS).filter((p) => p.familyDoc === d.id)
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal doctor-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="doc-head-id">
            <div className="doc-avatar">{d.initials}</div>
            <div>
              <h3>{d.name}{isCurrent && <span className="you-badge">You</span>}</h3>
              <span>{d.credentials} · {d.specialty}</span>
            </div>
          </div>
          <button className="modal-x" onClick={onClose}>✕</button>
        </div>
        <div className="patient-modal-body">
          <div className="pm-grid">
            <Field label="CPSO #" value={d.cpso} />
            <Field label="OHIP Billing #" value={d.billing} />
            <Field label="Clinic" value={d.clinic} />
            <Field label="Address" value={d.address} />
            <Field label="Phone" value={d.phone} />
            <Field label="Fax" value={d.fax} />
            <Field label="Email" value={d.email} />
            {d.panelSize != null && <Field label="Roster Size" value={`${d.panelSize} patients`} />}
          </div>
          {panel.length > 0 && (
            <div className="pm-section">
              <h4>Rostered Patients in this Demo</h4>
              <ul className="pm-list">{panel.map((p) => <li key={p.id}>{p.name} ({p.id})</li>)}</ul>
            </div>
          )}
          <p className="pm-foot muted">Read-only demo provider record.</p>
        </div>
      </div>
    </div>
  )
}

// ---------- create-new-patient modal ----------
function NewPatientModal({ prefill, onClose, onCreate }) {
  const [form, setForm] = useState({
    name: prefill?.name || '',
    dob: prefill?.dob || '',
    gender: '',
    healthCard: prefill?.healthCard || '',
    phone: prefill?.phone || '',
    address: '',
    pharmacy: prefill?.pharmacy || '',
    familyDoc: CURRENT_DOCTOR_ID,
    allergies: '',
    conditions: '',
    medications: ''
  })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const toList = (s) => s.split(',').map((x) => x.trim()).filter(Boolean)

  const submit = (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.dob) return
    onCreate({
      id: nextPatientId(),
      name: form.name.trim(),
      dob: form.dob,
      gender: form.gender || '—',
      healthCard: form.healthCard.trim() || '— not provided —',
      ohip: 'Pending verification',
      phone: form.phone.trim() || '—',
      address: form.address.trim() || '—',
      familyDoc: form.familyDoc,
      pharmacy: form.pharmacy.trim() || '—',
      allergies: toList(form.allergies).length ? toList(form.allergies) : ['No known drug allergies'],
      conditions: toList(form.conditions),
      medications: toList(form.medications),
      lastVisit: '2026-06-20'
    })
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal patient-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h3>Create New Patient</h3>
            <span>Pre-filled from the fax — review &amp; add to the EMR</span>
          </div>
          <button type="button" className="modal-x" onClick={onClose}>✕</button>
        </div>
        <div className="patient-modal-body">
          <div className="form-grid">
            <label className="fld"><span>Full name *</span><input value={form.name} onChange={set('name')} required /></label>
            <label className="fld"><span>Date of birth *</span><input type="date" value={form.dob} onChange={set('dob')} required /></label>
            <label className="fld"><span>Gender</span>
              <select value={form.gender} onChange={set('gender')}>
                <option value="">Select…</option>
                <option>Female</option>
                <option>Male</option>
                <option>Other / X</option>
              </select>
            </label>
            <label className="fld"><span>Health card (OHIP)</span><input value={form.healthCard} onChange={set('healthCard')} placeholder="1234-567-890-XX" /></label>
            <label className="fld"><span>Phone</span><input value={form.phone} onChange={set('phone')} /></label>
            <label className="fld"><span>Address</span><input value={form.address} onChange={set('address')} placeholder="Street, City, ON  A1A 1A1" /></label>
            <label className="fld"><span>Pharmacy</span><input value={form.pharmacy} onChange={set('pharmacy')} /></label>
            <label className="fld"><span>Family physician</span>
              <select value={form.familyDoc} onChange={set('familyDoc')}>
                {Object.values(DOCTORS)
                  .filter((d) => d.specialty.startsWith('Family'))
                  .map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="fld wide"><span>Allergies (comma-separated)</span><input value={form.allergies} onChange={set('allergies')} /></label>
            <label className="fld wide"><span>Active conditions (comma-separated)</span><input value={form.conditions} onChange={set('conditions')} /></label>
            <label className="fld wide"><span>Medications (comma-separated)</span><input value={form.medications} onChange={set('medications')} /></label>
          </div>
        </div>
        <div className="modal-foot">
          <span>New chart number assigned on save.</span>
          <div className="foot-btns">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-done" disabled={!form.name.trim() || !form.dob}>✓ Create patient</button>
          </div>
        </div>
      </form>
    </div>
  )
}

// ---------- manual EMR search modal ----------
function EmrSearchModal({ onClose, onOpenPatient }) {
  const [q, setQ] = useState('')
  const results = searchPatients(q)
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal patient-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>Search EMR</h3>
            <span>Find an existing patient to attach this document</span>
          </div>
          <button className="modal-x" onClick={onClose}>✕</button>
        </div>
        <div className="patient-modal-body">
          <input
            className="emr-search-input"
            autoFocus
            value={q}
            placeholder="Search by name, health card, or chart #…"
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="emr-results">
            {results.map((p) => (
              <button key={p.id} className="emr-result" onClick={() => onOpenPatient(p.id)}>
                <strong>{p.name}</strong>
                <span>{p.id} · DOB {fmtDate(p.dob)} · {p.healthCard}</span>
              </button>
            ))}
            {results.length === 0 && <div className="empty">No patients match “{q}”.</div>}
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- original-fax modal ----------
function OriginalModal({ fax, onClose }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>Original Fax</h3>
            <span>{fax.sender} · {fax.docType}</span>
          </div>
          <button className="modal-x" onClick={onClose}>✕</button>
        </div>
        <pre className="fax-paper">{fax.original}</pre>
        <div className="modal-foot">
          <span>Verify the AI's interpretation against the source document.</span>
          <div className="foot-btns">
            <button className="btn-ghost" onClick={() => printFax(fax)}>🖨 Print</button>
            <button className="btn-ghost" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- intro tour ----------
const TOUR_SLIDES = [
  {
    icon: '✚',
    title: 'Welcome to MedFlow AI',
    body: 'Your AI-powered clinical intake for OSCAR EMR. This quick tour shows how MedFlow triages incoming faxes so nothing slips through the cracks.'
  },
  {
    icon: '🗂️',
    title: 'A smart, organized inbox',
    body: 'Faxes are auto-grouped by type — Labs, Referrals, Pharmacy, Messages — and sorted by urgency, so the most critical documents always rise to the top.'
  },
  {
    icon: '🧠',
    title: 'AI triage & extraction',
    body: 'Every fax gets an AI summary, a triage category, and structured data pulled straight from the page — patient, labs, medications, and a confidence score.'
  },
  {
    icon: '📈',
    title: 'See what changed',
    body: 'For lab reports, the “What Changed” card compares new results against the prior ones — with trend arrows, % change, and a plain-language read.'
  },
  {
    icon: '👤',
    title: 'Patients & providers',
    body: 'Click a patient match to open their full EMR chart, create a new patient from a fax, or look up any doctor’s profile in a single click.'
  },
  {
    icon: '✅',
    title: 'Act, complete & track',
    body: 'Check off recommended actions (add your own too), mark faxes done, and close care gaps. Finished work moves out of your way automatically.'
  },
  {
    icon: '💬',
    title: 'Ask the AI anything',
    body: 'Use “Ask AI” to find patients or doctors, pull a lab value, check referral quality, or navigate the app — just by typing. That’s it, you’re ready!'
  }
]

function IntroTour({ onClose }) {
  const [i, setI] = useState(0)
  const last = i === TOUR_SLIDES.length - 1
  const s = TOUR_SLIDES[i]
  return (
    <div className="tour-overlay">
      <div className="tour-card">
        <button className="tour-skip" onClick={onClose}>Skip tour</button>
        <div className="tour-icon">{s.icon}</div>
        <div className="tour-step">Step {i + 1} of {TOUR_SLIDES.length}</div>
        <h2>{s.title}</h2>
        <p>{s.body}</p>
        <div className="tour-dots">
          {TOUR_SLIDES.map((_, j) => (
            <button
              key={j}
              className={`tour-dot ${j === i ? 'on' : ''}`}
              aria-label={`Go to step ${j + 1}`}
              onClick={() => setI(j)}
            />
          ))}
        </div>
        <div className="tour-nav">
          <button className="btn-ghost" disabled={i === 0} onClick={() => setI((n) => n - 1)}>Back</button>
          <button className="btn-done" onClick={() => (last ? onClose() : setI((n) => n + 1))}>
            {last ? '✓ Get started' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------- app ----------
export default function App() {
  const [selectedId, setSelectedId] = useState(FAXES[0].id)
  const [filter, setFilter] = useState('all')
  const [showOriginal, setShowOriginal] = useState(false)
  const [showGaps, setShowGaps] = useState(true)
  const [actionsByFax, setActionsByFax] = useState({})
  const [customByFax, setCustomByFax] = useState({})
  const [removedByFax, setRemovedByFax] = useState({})
  const [doneIds, setDoneIds] = useState(() => new Set())
  const [doneGaps, setDoneGaps] = useState(() => new Set())
  const [showChat, setShowChat] = useState(false)
  const [chatSeed, setChatSeed] = useState(null)
  const [showTour, setShowTour] = useState(() => {
    try { return !localStorage.getItem('medflow_tour_seen') } catch { return true }
  })
  const [patientModalId, setPatientModalId] = useState(null)
  const [doctorModalId, setDoctorModalId] = useState(null)
  const [removedFaxIds, setRemovedFaxIds] = useState(() => new Set())
  const [newPatientFax, setNewPatientFax] = useState(null)
  const [showEmrSearch, setShowEmrSearch] = useState(false)
  const [, setPatientVersion] = useState(0) // bump to re-render after library mutation

  // Counts reflect only open (not-done) tasks; completed tasks roll up into
  // their own `completed` tally that drives the Completed folder. Deleted
  // (duplicate) faxes are excluded entirely.
  const counts = useMemo(() => {
    const out = { all: 0, completed: 0 }
    for (const fx of FAXES) {
      if (removedFaxIds.has(fx.id)) continue
      if (doneIds.has(fx.id)) {
        out.completed++
        continue
      }
      out.all++
      out[fx.category] = (out[fx.category] || 0) + 1
    }
    return out
  }, [doneIds, removedFaxIds])

  // The Completed folder shows only done tasks; every other view shows only
  // open ones, so checked tasks move out of the working inbox.
  const visible = useMemo(() => {
    const live = FAXES.filter((f) => !removedFaxIds.has(f.id))
    if (filter === 'completed') return live.filter((f) => doneIds.has(f.id))
    return live.filter((f) => !doneIds.has(f.id) && (filter === 'all' || f.category === filter))
  }, [filter, doneIds, removedFaxIds])

  const fax = FAXES.find((f) => f.id === selectedId) || visible[0] || FAXES[0]
  const actioned = actionsByFax[fax.id] || []
  const customActions = customByFax[fax.id] || []
  const removedActions = removedByFax[fax.id] || []

  // Toggle so a checked recommended action can be unchecked again.
  const handleAction = (label) => {
    setActionsByFax((prev) => {
      const cur = prev[fax.id] || []
      const next = cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label]
      return { ...prev, [fax.id]: next }
    })
  }

  const handleAddAction = (label) => {
    setCustomByFax((prev) => ({
      ...prev,
      [fax.id]: [...(prev[fax.id] || []), label]
    }))
    // A re-added label should not stay hidden by a prior delete.
    setRemovedByFax((prev) => ({
      ...prev,
      [fax.id]: (prev[fax.id] || []).filter((l) => l !== label)
    }))
  }

  const handleRemoveAction = (label, isCustom) => {
    if (isCustom) {
      setCustomByFax((prev) => ({
        ...prev,
        [fax.id]: (prev[fax.id] || []).filter((l) => l !== label)
      }))
    } else {
      setRemovedByFax((prev) => ({
        ...prev,
        [fax.id]: [...(prev[fax.id] || []), label]
      }))
    }
    // Drop any checked state for the removed action.
    setActionsByFax((prev) => ({
      ...prev,
      [fax.id]: (prev[fax.id] || []).filter((l) => l !== label)
    }))
  }

  const toggleDone = (id) => {
    setDoneIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const toggleGap = (id) => {
    setDoneGaps((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const openFax = (id) => {
    setFilter(doneIds.has(id) ? 'completed' : 'all')
    setSelectedId(id)
  }

  // Delete a (duplicate) fax from the inbox and move selection on.
  const deleteFax = (id) => {
    setRemovedFaxIds((prev) => new Set(prev).add(id))
    const nextFax = FAXES.find((f) => f.id !== id && !removedFaxIds.has(f.id) && !doneIds.has(f.id))
    if (id === fax.id && nextFax) setSelectedId(nextFax.id)
  }

  // Add a new patient to the EMR library, link it to the originating fax, and
  // open their freshly-created chart.
  const createPatient = (record) => {
    PATIENTS[record.id] = record
    if (newPatientFax) {
      newPatientFax.match = {
        status: 'matched',
        patientId: record.id,
        confidence: 1,
        patient: {
          name: record.name,
          dob: record.dob,
          healthCard: record.healthCard,
          phone: record.phone,
          familyDoc: record.familyDoc
        }
      }
    }
    setPatientVersion((v) => v + 1)
    setNewPatientFax(null)
    setPatientModalId(record.id)
  }

  // Route a chat link button to the right view/modal.
  const handleChatLink = (link) => {
    if (link.type === 'fax') { openFax(link.id); setShowChat(false) }
    else if (link.type === 'patient') setPatientModalId(link.id)
    else if (link.type === 'doctor') setDoctorModalId(link.id)
    else if (link.type === 'filter') { setFilter(link.id); setShowChat(false) }
    else if (link.type === 'caregaps') { setShowGaps(true); setShowChat(false) }
  }

  const closeChat = () => { setShowChat(false); setChatSeed(null) }

  const closeTour = () => {
    setShowTour(false)
    try { localStorage.setItem('medflow_tour_seen', '1') } catch { /* ignore */ }
  }

  // Open the assistant pre-loaded with this referral's quality assessment.
  const discussReferral = (f) => {
    const q = assessReferral(f)
    const strengths = q.checks.filter((c) => c.ok).map((c) => `  ✓ ${c.label}`)
    const gaps = q.checks.filter((c) => !c.ok).map((c) => `  ✕ ${c.label}`)
    const text =
      `Referral quality — ${f.title}\n` +
      `Score ${q.score}/100 (Grade ${q.grade}) · ${q.passed}/${q.total} checks passed.\n\n` +
      (strengths.length ? `What's solid:\n${strengths.join('\n')}\n\n` : '') +
      (gaps.length ? `What's missing:\n${gaps.join('\n')}\n\n` : '') +
      (q.suggestions.length
        ? `How to improve it:\n${q.suggestions.map((s) => `- ${s}`).join('\n')}`
        : 'This referral passes every completeness check — good to action. 🎉') +
      '\n\nAsk me "how do I improve referrals?" for more.'
    setChatSeed({ role: 'ai', text, links: [{ type: 'fax', id: f.id, label: `Open: ${f.title}` }] })
    setShowChat(true)
  }

  const openFaxes = FAXES.filter((f) => !doneIds.has(f.id) && !removedFaxIds.has(f.id))
  const openCount = openFaxes.length
  const urgentCount = openFaxes.filter((f) => f.category === 'red').length
  const reviewCount = openFaxes.filter((f) => f.category === 'orange').length
  const openGapCount = CARE_GAPS.filter((g) => !doneGaps.has(g.id)).length

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">✚</span>
          <div>
            <strong>MedFlow AI</strong>
            <span className="tagline">Intelligent Clinical Intake · OSCAR EMR</span>
          </div>
        </div>
        <div className="stats">
          <Stat n={openCount} label="Incoming today" />
          <Stat n={urgentCount} label="Urgent" />
          <Stat n={reviewCount} label="Need review" />
          <Stat n={openGapCount} label="Care gaps" />
        </div>
        <div className="user">
          <button className="toggle" title="Replay the intro tour" onClick={() => setShowTour(true)}>🎓 Tour</button>
          <button className="ask-ai" onClick={() => setShowChat(true)}>💬 Ask AI</button>
          <button className={`toggle ${showGaps ? 'on' : ''}`} onClick={() => setShowGaps((s) => !s)}>
            {showGaps ? 'Hide' : 'Show'} Care Gaps
          </button>
          <button
            className="avatar"
            title={`${getDoctor(CURRENT_DOCTOR_ID).name} — view profile`}
            onClick={() => setDoctorModalId(CURRENT_DOCTOR_ID)}
          >
            {getDoctor(CURRENT_DOCTOR_ID).initials}
          </button>
        </div>
      </header>

      <div className="layout">
        <Inbox
          faxes={visible}
          selectedId={fax.id}
          onSelect={setSelectedId}
          filter={filter}
          setFilter={setFilter}
          counts={counts}
          doneIds={doneIds}
          onToggleDone={toggleDone}
          openCount={openCount}
        />
        <main className="content">
          <Detail
            fax={fax}
            actioned={actioned}
            customActions={customActions}
            removedActions={removedActions}
            onAddAction={handleAddAction}
            onRemoveAction={handleRemoveAction}
            onOpenPatient={setPatientModalId}
            duplicateOf={DUPLICATE_OF[fax.id] ? FAXES.find((f) => f.id === DUPLICATE_OF[fax.id]) : null}
            onDeleteFax={() => deleteFax(fax.id)}
            onCreatePatient={() => setNewPatientFax(fax)}
            onSearchEmr={() => setShowEmrSearch(true)}
            onDiscussReferral={discussReferral}
            done={doneIds.has(fax.id)}
            onToggleDone={() => toggleDone(fax.id)}
            onViewOriginal={() => setShowOriginal(true)}
            onAction={handleAction}
          />
          {showGaps && (
            <CareGaps doneGaps={doneGaps} onToggleGap={toggleGap} onOpenPatient={setPatientModalId} />
          )}
          <footer className="app-footer">Produced by 404_Team_Not_Found</footer>
        </main>
      </div>

      {showOriginal && <OriginalModal fax={fax} onClose={() => setShowOriginal(false)} />}
      {showTour && <IntroTour onClose={closeTour} />}
      {showChat && <ChatBot onClose={closeChat} onLink={handleChatLink} seed={chatSeed} />}
      {patientModalId && (
        <PatientModal
          patientId={patientModalId}
          onClose={() => setPatientModalId(null)}
          onOpenDoctor={(id) => { setPatientModalId(null); setDoctorModalId(id) }}
          onOpenFax={(id) => { setPatientModalId(null); openFax(id) }}
        />
      )}
      {doctorModalId && (
        <DoctorModal
          doctorId={doctorModalId}
          isCurrent={doctorModalId === CURRENT_DOCTOR_ID}
          onClose={() => setDoctorModalId(null)}
        />
      )}
      {newPatientFax && (
        <NewPatientModal
          prefill={newPatientFax.match?.prefill || { name: newPatientFax.extracted.patientName, dob: newPatientFax.extracted.dob, healthCard: newPatientFax.extracted.healthCard, pharmacy: newPatientFax.extracted.pharmacy }}
          onClose={() => setNewPatientFax(null)}
          onCreate={createPatient}
        />
      )}
      {showEmrSearch && (
        <EmrSearchModal
          onClose={() => setShowEmrSearch(false)}
          onOpenPatient={(id) => { setShowEmrSearch(false); setPatientModalId(id) }}
        />
      )}
    </div>
  )
}

function Stat({ n, label, tone }) {
  return (
    <div className="stat">
      <span className="stat-n" style={tone ? { color: tone } : undefined}>{n}</span>
      <span className="stat-l">{label}</span>
    </div>
  )
}
