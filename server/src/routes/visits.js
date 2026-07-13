import { Router } from "express";
import { db, parseVisit, parsePatient } from "../db.js";
import { generateClinicalBrief, generatePatientSummary, generateIntakeSummary, aiProvider } from "../services/aiService.js";
import { ensureIntakeToken, getIntake, listDocuments, listDocumentsWithContent, addDocument, saveIntake } from "../services/intakeService.js";
import { sendVisitEmail, emailProvider } from "../services/emailService.js";

const router = Router();

const visitWithNames = `
  SELECT v.*, p.name AS patient_name, u.name AS doctor_name
  FROM visits v
  JOIN patients p ON p.id = v.patient_id
  JOIN users u ON u.id = v.doctor_id
`;

router.get("/", (req, res) => {
  const rows = db.prepare(`${visitWithNames} ORDER BY v.scheduled_at DESC`).all();
  res.json(rows.map(parseVisit));
});

router.get("/:id", (req, res) => {
  const row = db.prepare(`${visitWithNames} WHERE v.id = ?`).get(req.params.id);
  if (!row) return res.status(404).json({ error: "Visit not found" });
  const briefs = db
    .prepare("SELECT * FROM briefs WHERE visit_id = ? ORDER BY created_at DESC")
    .all(req.params.id);
  const emails = db
    .prepare("SELECT id, to_email, subject, status, sent_at FROM emails WHERE visit_id = ? ORDER BY sent_at DESC")
    .all(req.params.id);
  const intakeToken = ensureIntakeToken(req.params.id);
  res.json({
    ...parseVisit(row),
    briefs,
    emails,
    intake: getIntake(req.params.id),
    intake_documents: listDocuments(req.params.id),
    intake_token: intakeToken,
  });
});

router.post("/", (req, res) => {
  const { patient_id, scheduled_at, reason } = req.body || {};
  if (!patient_id || !scheduled_at) {
    return res.status(400).json({ error: "patient_id and scheduled_at are required" });
  }
  const patient = db.prepare("SELECT id FROM patients WHERE id = ?").get(patient_id);
  if (!patient) return res.status(404).json({ error: "Patient not found" });
  const info = db
    .prepare("INSERT INTO visits (patient_id, doctor_id, scheduled_at, reason) VALUES (?, ?, ?, ?)")
    .run(patient_id, req.user.id, scheduled_at, reason || null);
  const row = db.prepare(`${visitWithNames} WHERE v.id = ?`).get(info.lastInsertRowid);
  res.status(201).json(parseVisit(row));
});

// Record the consultation outcome (diagnosis, notes, prescriptions, follow-up)
router.put("/:id", (req, res) => {
  const existing = db.prepare("SELECT * FROM visits WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Visit not found" });
  const v = { ...parseVisit(existing), ...req.body };
  db.prepare(
    `UPDATE visits SET scheduled_at=?, reason=?, status=?, diagnosis=?, doctor_notes=?, prescriptions=?, follow_up=? WHERE id=?`
  ).run(
    v.scheduled_at,
    v.reason,
    v.status,
    v.diagnosis,
    v.doctor_notes,
    JSON.stringify(v.prescriptions || []),
    v.follow_up,
    req.params.id
  );
  const row = db.prepare(`${visitWithNames} WHERE v.id = ?`).get(req.params.id);
  res.json(parseVisit(row));
});

router.get("/:id/intake", (req, res) => {
  const visitRow = db.prepare(`${visitWithNames} WHERE v.id = ?`).get(req.params.id);
  if (!visitRow) return res.status(404).json({ error: "Visit not found" });
  res.json({
    visit: parseVisit(visitRow),
    intake: getIntake(req.params.id),
    documents: listDocuments(req.params.id),
    intake_token: ensureIntakeToken(req.params.id),
  });
});

router.post("/:id/intake/documents", (req, res) => {
  const visitRow = db.prepare("SELECT * FROM visits WHERE id = ?").get(req.params.id);
  if (!visitRow) return res.status(404).json({ error: "Visit not found" });
  const { filename, mimeType, note, contentText, contentBase64 } = req.body || {};
  if (!filename || (!contentText && !contentBase64)) return res.status(400).json({ error: "filename and document content are required" });
  const doc = addDocument(req.params.id, { filename, mimeType, note, contentText, contentBase64 });
  res.status(201).json(doc);
});

router.post("/:id/intake/summary", async (req, res) => {
  const visitRow = db.prepare("SELECT * FROM visits WHERE id = ?").get(req.params.id);
  if (!visitRow) return res.status(404).json({ error: "Visit not found" });
  const { historyText, symptoms, symptomDuration, medicationChanges } = req.body || {};
  const patient = parsePatient(db.prepare("SELECT * FROM patients WHERE id = ?").get(parseVisit(visitRow).patient_id));
  const documents = listDocumentsWithContent(req.params.id);
  const intakeFields = {
    history_text: historyText,
    symptoms,
    symptom_duration: symptomDuration,
    medication_changes: medicationChanges,
  };
  try {
    const summary = await generateIntakeSummary(patient, intakeFields, documents);
    const intake = saveIntake(req.params.id, { historyText, symptoms, symptomDuration, medicationChanges, summary });
    res.json({ summary, intake });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// Before the consultation: one-page clinical brief for the doctor
router.post("/:id/brief", async (req, res) => {
  const visitRow = db.prepare("SELECT * FROM visits WHERE id = ?").get(req.params.id);
  if (!visitRow) return res.status(404).json({ error: "Visit not found" });
  const visit = parseVisit(visitRow);
  const patient = parsePatient(db.prepare("SELECT * FROM patients WHERE id = ?").get(visit.patient_id));
  const pastVisits = db
    .prepare("SELECT * FROM visits WHERE patient_id = ? AND id != ? ORDER BY scheduled_at DESC")
    .all(visit.patient_id, visit.id)
    .map(parseVisit);
  const intake = getIntake(visit.id);
  const documents = listDocumentsWithContent(visit.id);
  try {
    const content = await generateClinicalBrief(patient, visit, pastVisits, intake, documents);
    const info = db
      .prepare("INSERT INTO briefs (visit_id, type, content, generated_by) VALUES (?, 'clinical_brief', ?, ?)")
      .run(visit.id, content, aiProvider);
    res.status(201).json(db.prepare("SELECT * FROM briefs WHERE id = ?").get(info.lastInsertRowid));
  } catch (err) {
    console.error("Clinical brief generation failed:", err);
    res.status(502).json({ error: "Brief generation failed: " + err.message });
  }
});

// After the consultation: plain-English summary for the patient
router.post("/:id/summary", async (req, res) => {
  const visitRow = db.prepare("SELECT * FROM visits WHERE id = ?").get(req.params.id);
  if (!visitRow) return res.status(404).json({ error: "Visit not found" });
  const visit = parseVisit(visitRow);
  if (!visit.diagnosis && !visit.doctor_notes) {
    return res.status(400).json({ error: "Record a diagnosis or notes before generating the patient summary" });
  }
  const patient = parsePatient(db.prepare("SELECT * FROM patients WHERE id = ?").get(visit.patient_id));
  try {
    const content = await generatePatientSummary(patient, visit);
    const info = db
      .prepare("INSERT INTO briefs (visit_id, type, content, generated_by) VALUES (?, 'patient_summary', ?, ?)")
      .run(visit.id, content, aiProvider);
    res.status(201).json(db.prepare("SELECT * FROM briefs WHERE id = ?").get(info.lastInsertRowid));
  } catch (err) {
    console.error("Patient summary generation failed:", err);
    res.status(502).json({ error: "Summary generation failed: " + err.message });
  }
});

// Deliver the latest patient summary to the patient's inbox.
// Locally this records to the outbox (simulated SES); with SMTP_* set it really sends.
router.post("/:id/email-summary", async (req, res) => {
  const visitRow = db.prepare(`${visitWithNames} WHERE v.id = ?`).get(req.params.id);
  if (!visitRow) return res.status(404).json({ error: "Visit not found" });
  const visit = parseVisit(visitRow);
  const patient = parsePatient(db.prepare("SELECT * FROM patients WHERE id = ?").get(visit.patient_id));
  if (!patient.email) {
    return res.status(400).json({ error: "This patient has no email address on record" });
  }
  const summary = db
    .prepare("SELECT * FROM briefs WHERE visit_id = ? AND type = 'patient_summary' ORDER BY created_at DESC LIMIT 1")
    .get(visit.id);
  if (!summary) {
    return res.status(400).json({ error: "Generate the patient summary before emailing it" });
  }
  const visitDate = new Date(visit.scheduled_at).toLocaleDateString();
  const bodyMarkdown = `# Your visit summary — ${visitDate}

Hello ${patient.name},

Thank you for visiting ${visit.doctor_name}. Here is a summary of your visit, written so it's easy to refer back to.

${summary.content}

---
*This summary is for your reference and does not replace medical advice. If anything is unclear, contact your care team.*`;
  try {
    const email = await sendVisitEmail({
      visitId: visit.id,
      toEmail: patient.email,
      toName: patient.name,
      subject: `Your visit summary from ${visit.doctor_name} — ${visitDate}`,
      bodyMarkdown,
    });
    res.status(201).json({ ...email, provider: emailProvider });
  } catch (err) {
    console.error("Email delivery failed:", err);
    res.status(502).json({ error: "Email delivery failed: " + err.message });
  }
});

export default router;
