import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DB_PATH || path.join(__dirname, "..", "carebrief.db");

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'doctor',
  specialty     TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS patients (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  dob         TEXT,
  sex         TEXT,
  phone       TEXT,
  email       TEXT,
  allergies   TEXT NOT NULL DEFAULT '[]',
  conditions  TEXT NOT NULL DEFAULT '[]',
  medications TEXT NOT NULL DEFAULT '[]',
  history     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS visits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id   INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id    INTEGER NOT NULL REFERENCES users(id),
  scheduled_at TEXT NOT NULL,
  reason       TEXT,
  status       TEXT NOT NULL DEFAULT 'scheduled',
  diagnosis    TEXT,
  doctor_notes TEXT,
  prescriptions TEXT NOT NULL DEFAULT '[]',
  follow_up    TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS briefs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id   INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  content    TEXT NOT NULL,
  generated_by TEXT NOT NULL DEFAULT 'mock',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

export function parsePatient(row) {
  if (!row) return null;
  return {
    ...row,
    allergies: JSON.parse(row.allergies || "[]"),
    conditions: JSON.parse(row.conditions || "[]"),
    medications: JSON.parse(row.medications || "[]"),
  };
}

export function parseVisit(row) {
  if (!row) return null;
  return { ...row, prescriptions: JSON.parse(row.prescriptions || "[]") };
}
