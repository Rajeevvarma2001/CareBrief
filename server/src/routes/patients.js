import { Router } from "express";
import { db, parsePatient } from "../db.js";

const router = Router();

router.get("/", (req, res) => {
  const rows = db.prepare("SELECT * FROM patients ORDER BY name").all();
  res.json(rows.map(parsePatient));
});

router.get("/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM patients WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Patient not found" });
  res.json(parsePatient(row));
});

router.post("/", (req, res) => {
  const { name, dob, sex, phone, email, allergies, conditions, medications, history } = req.body || {};
  if (!name) return res.status(400).json({ error: "name is required" });
  const info = db
    .prepare(
      `INSERT INTO patients (name, dob, sex, phone, email, allergies, conditions, medications, history)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      name,
      dob || null,
      sex || null,
      phone || null,
      email || null,
      JSON.stringify(allergies || []),
      JSON.stringify(conditions || []),
      JSON.stringify(medications || []),
      history || null
    );
  const row = db.prepare("SELECT * FROM patients WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json(parsePatient(row));
});

router.put("/:id", (req, res) => {
  const existing = db.prepare("SELECT * FROM patients WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Patient not found" });
  const p = { ...parsePatient(existing), ...req.body };
  db.prepare(
    `UPDATE patients SET name=?, dob=?, sex=?, phone=?, email=?, allergies=?, conditions=?, medications=?, history=? WHERE id=?`
  ).run(
    p.name,
    p.dob,
    p.sex,
    p.phone,
    p.email,
    JSON.stringify(p.allergies || []),
    JSON.stringify(p.conditions || []),
    JSON.stringify(p.medications || []),
    p.history,
    req.params.id
  );
  const row = db.prepare("SELECT * FROM patients WHERE id = ?").get(req.params.id);
  res.json(parsePatient(row));
});

export default router;
