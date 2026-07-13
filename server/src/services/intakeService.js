import crypto from "crypto";
import { db, parseVisit } from "../db.js";

export function ensureIntakeToken(visitId) {
  const visit = db.prepare("SELECT id, intake_token FROM visits WHERE id = ?").get(visitId);
  if (!visit) return null;
  if (visit.intake_token) return visit.intake_token;
  const token = crypto.randomBytes(24).toString("base64url");
  db.prepare("UPDATE visits SET intake_token = ? WHERE id = ?").run(token, visitId);
  return token;
}

export function visitByToken(token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT v.*, p.name AS patient_name, u.name AS doctor_name
       FROM visits v
       JOIN patients p ON p.id = v.patient_id
       JOIN users u ON u.id = v.doctor_id
       WHERE v.intake_token = ?`
    )
    .get(token);
  return parseVisit(row);
}

export function getIntake(visitId) {
  return db
    .prepare("SELECT * FROM visit_intake WHERE visit_id = ? ORDER BY updated_at DESC LIMIT 1")
    .get(visitId);
}

// Document metadata only — raw content stays server-side.
export function listDocuments(visitId) {
  return db
    .prepare(
      "SELECT id, visit_id, filename, mime_type, note, uploaded_at FROM visit_intake_documents WHERE visit_id = ? ORDER BY uploaded_at DESC"
    )
    .all(visitId);
}

export function listDocumentsWithContent(visitId) {
  return db
    .prepare("SELECT * FROM visit_intake_documents WHERE visit_id = ? ORDER BY uploaded_at DESC")
    .all(visitId);
}

export function addDocument(visitId, { filename, mimeType, note, contentText, contentBase64 }) {
  const isText =
    Boolean(contentText) ||
    (mimeType || "").startsWith("text/") ||
    /\.(txt|md|json|csv)$/i.test(filename || "");
  const text = contentText || (isText && contentBase64 ? Buffer.from(contentBase64, "base64").toString("utf8") : null);
  const base64 = !text ? contentBase64 || null : null;
  const info = db
    .prepare(
      "INSERT INTO visit_intake_documents (visit_id, filename, mime_type, content, content_base64, note) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(visitId, filename, mimeType || null, text, base64, note || null);
  return db
    .prepare(
      "SELECT id, visit_id, filename, mime_type, note, uploaded_at FROM visit_intake_documents WHERE id = ?"
    )
    .get(info.lastInsertRowid);
}

export function saveIntake(visitId, { historyText, symptoms, symptomDuration, medicationChanges, summary }) {
  db.prepare(
    `INSERT INTO visit_intake (visit_id, history_text, symptoms, symptom_duration, medication_changes, summary)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(visitId, historyText || null, symptoms || null, symptomDuration || null, medicationChanges || null, summary || null);
  return getIntake(visitId);
}
