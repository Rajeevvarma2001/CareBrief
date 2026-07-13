import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import patientRoutes from "./routes/patients.js";
import visitRoutes from "./routes/visits.js";
import intakeRoutes from "./routes/intake.js";
import { requireAuth } from "./middleware/auth.js";
import { aiProvider } from "./services/aiService.js";
import { emailProvider } from "./services/emailService.js";
import { db } from "./db.js";

const app = express();
app.use(cors());
// Uploaded intake documents arrive as base64 JSON, so allow larger bodies.
app.use(express.json({ limit: "15mb" }));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", ai: aiProvider, email: emailProvider });
});

app.use("/api/auth", authRoutes);
// Patient-facing intake links authenticate by per-visit token, not JWT.
app.use("/api/intake", intakeRoutes);
app.use("/api/patients", requireAuth, patientRoutes);
app.use("/api/visits", requireAuth, visitRoutes);

// Outbox: every email CareBrief has sent (or simulated sending locally).
app.get("/api/emails", requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT e.*, p.name AS patient_name
       FROM emails e
       JOIN visits v ON v.id = e.visit_id
       JOIN patients p ON p.id = v.patient_id
       ORDER BY e.sent_at DESC`
    )
    .all();
  res.json(rows);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`CareBrief API listening on http://localhost:${PORT} (AI: ${aiProvider}, email: ${emailProvider})`);
});
