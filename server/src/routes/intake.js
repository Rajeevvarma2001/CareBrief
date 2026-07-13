import { Router } from "express";
import { db, parsePatient } from "../db.js";
import { visitByToken, getIntake, listDocuments, listDocumentsWithContent, addDocument, saveIntake } from "../services/intakeService.js";
import { generateIntakeSummary } from "../services/aiService.js";

// Public patient-facing routes. Access is granted by the per-visit intake
// token (the "secure intake link"), not by a staff JWT. Locally this stands
// in for the tokenized links a hospital would send at booking time.
const router = Router();

function requireVisit(req, res, next) {
  const visit = visitByToken(req.params.token);
  if (!visit) return res.status(404).json({ error: "This intake link is invalid or has expired" });
  req.visit = visit;
  next();
}

router.get("/:token", requireVisit, (req, res) => {
  const v = req.visit;
  res.json({
    visit: {
      scheduled_at: v.scheduled_at,
      reason: v.reason,
      status: v.status,
      patient_name: v.patient_name,
      doctor_name: v.doctor_name,
    },
    intake: getIntake(v.id),
    documents: listDocuments(v.id),
  });
});

router.post("/:token/documents", requireVisit, (req, res) => {
  const { filename, mimeType, note, contentText, contentBase64 } = req.body || {};
  if (!filename || (!contentText && !contentBase64)) {
    return res.status(400).json({ error: "filename and document content are required" });
  }
  const doc = addDocument(req.visit.id, { filename, mimeType, note, contentText, contentBase64 });
  res.status(201).json(doc);
});

router.post("/:token/submit", requireVisit, async (req, res) => {
  const { historyText, symptoms, symptomDuration, medicationChanges } = req.body || {};
  const documents = listDocumentsWithContent(req.visit.id);
  if (!historyText && !symptoms && !documents.length) {
    return res.status(400).json({ error: "Share some history, symptoms, or documents first" });
  }
  const patient = parsePatient(db.prepare("SELECT * FROM patients WHERE id = ?").get(req.visit.patient_id));
  const intakeFields = {
    history_text: historyText,
    symptoms,
    symptom_duration: symptomDuration,
    medication_changes: medicationChanges,
  };
  try {
    const summary = await generateIntakeSummary(patient, intakeFields, documents);
    const intake = saveIntake(req.visit.id, {
      historyText,
      symptoms,
      symptomDuration,
      medicationChanges,
      summary,
    });
    res.status(201).json({ intake });
  } catch (err) {
    console.error("Intake summary generation failed:", err);
    res.status(502).json({ error: "Intake summary failed: " + err.message });
  }
});

export default router;
