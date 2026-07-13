import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import patientRoutes from "./routes/patients.js";
import visitRoutes from "./routes/visits.js";
import { requireAuth } from "./middleware/auth.js";
import { aiProvider } from "./services/aiService.js";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", ai: aiProvider });
});

app.use("/api/auth", authRoutes);
app.use("/api/patients", requireAuth, patientRoutes);
app.use("/api/visits", requireAuth, visitRoutes);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`CareBrief API listening on http://localhost:${PORT} (AI: ${aiProvider})`);
});
