import { Router } from "express";
import { db, parseVisit, parsePatient } from "../db.js";
import { generateClinicalBrief, generatePatientSummary, aiProvider } from "../services/aiService.js";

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
  res.json({ ...parseVisit(row), briefs });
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
  try {
    const content = await generateClinicalBrief(patient, visit, pastVisits);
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

export default router;
