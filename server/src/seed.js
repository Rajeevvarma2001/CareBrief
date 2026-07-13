import bcrypt from "bcryptjs";
import { db } from "./db.js";

const userCount = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
if (userCount > 0) {
  console.log("Database already seeded — skipping.");
  process.exit(0);
}

const doctor = db
  .prepare("INSERT INTO users (email, password_hash, name, role, specialty) VALUES (?, ?, ?, 'doctor', ?)")
  .run("doctor@carebrief.demo", bcrypt.hashSync("password123", 10), "Dr. Sarah Chen", "Internal Medicine");

const patients = [
  {
    name: "Ravi Kumar",
    dob: "1968-03-14",
    sex: "Male",
    phone: "555-0101",
    email: "ravi.kumar@example.com",
    allergies: ["Penicillin"],
    conditions: ["Type 2 Diabetes", "Hypertension"],
    medications: [
      { name: "Metformin", dose: "500mg", frequency: "twice daily" },
      { name: "Lisinopril", dose: "10mg", frequency: "once daily" },
    ],
    history: "Diagnosed with Type 2 Diabetes in 2018. Blood pressure controlled on current regimen. Father had coronary artery disease.",
  },
  {
    name: "Maria Lopez",
    dob: "1990-11-02",
    sex: "Female",
    phone: "555-0102",
    email: "maria.lopez@example.com",
    allergies: [],
    conditions: ["Asthma"],
    medications: [{ name: "Albuterol inhaler", dose: "90mcg", frequency: "as needed" }],
    history: "Mild intermittent asthma since childhood. Last exacerbation two years ago.",
  },
  {
    name: "James Whitfield",
    dob: "1955-07-21",
    sex: "Male",
    phone: "555-0103",
    email: "james.whitfield@example.com",
    allergies: ["Sulfa drugs", "Shellfish"],
    conditions: ["Atrial Fibrillation", "Osteoarthritis"],
    medications: [
      { name: "Apixaban", dose: "5mg", frequency: "twice daily" },
      { name: "Acetaminophen", dose: "500mg", frequency: "as needed for joint pain" },
    ],
    history: "AFib diagnosed 2021, on anticoagulation. Bilateral knee osteoarthritis.",
  },
];

const insertPatient = db.prepare(
  `INSERT INTO patients (name, dob, sex, phone, email, allergies, conditions, medications, history)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const patientIds = patients.map((p) =>
  insertPatient.run(
    p.name, p.dob, p.sex, p.phone, p.email,
    JSON.stringify(p.allergies), JSON.stringify(p.conditions), JSON.stringify(p.medications), p.history
  ).lastInsertRowid
);

const insertVisit = db.prepare(
  `INSERT INTO visits (patient_id, doctor_id, scheduled_at, reason, status, diagnosis, doctor_notes, prescriptions, follow_up)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

// A completed past visit for Ravi
insertVisit.run(
  patientIds[0], doctor.lastInsertRowid, "2026-05-20T10:00:00", "Quarterly diabetes check-up", "completed",
  "Type 2 Diabetes — stable, HbA1c 6.9%",
  "Glycemic control improved since last visit. Continue current regimen. Encouraged 30 min daily walking.",
  JSON.stringify([{ name: "Metformin", frequency: "500mg twice daily", withFood: true, purpose: "keeps your blood sugar at a healthy level" }]),
  "Repeat HbA1c in 3 months"
);

// Upcoming visits
const today = new Date().toISOString().slice(0, 10);
insertVisit.run(patientIds[0], doctor.lastInsertRowid, `${today}T09:30:00`, "Follow-up: occasional dizziness in the mornings", "scheduled", null, null, "[]", null);
insertVisit.run(patientIds[1], doctor.lastInsertRowid, `${today}T11:00:00`, "Wheezing after exercise, wants asthma plan review", "scheduled", null, null, "[]", null);
insertVisit.run(patientIds[2], doctor.lastInsertRowid, `${today}T14:15:00`, "Knee pain worsening, review pain management", "scheduled", null, null, "[]", null);

console.log("Seeded demo data:");
console.log("  Doctor login: doctor@carebrief.demo / password123");
console.log(`  Patients: ${patients.map((p) => p.name).join(", ")}`);
