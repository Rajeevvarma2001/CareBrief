import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import MarkdownView from "../components/MarkdownView.jsx";

// Staff-side intake view: front desk can capture intake on the patient's
// behalf, or copy the secure link for the patient to fill in themselves.
export default function VisitIntake() {
  const { id } = useParams();
  const [visit, setVisit] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [intakeToken, setIntakeToken] = useState(null);
  const [form, setForm] = useState({ symptoms: "", symptomDuration: "", medicationChanges: "", historyText: "" });
  const [summary, setSummary] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  const load = async () => {
    try {
      const data = await api(`/visits/${id}/intake`);
      setVisit(data.visit);
      setDocuments(data.documents || []);
      setIntakeToken(data.intake_token || null);
      setSummary(data.intake?.summary || "");
      if (data.intake) {
        setForm({
          symptoms: data.intake.symptoms || "",
          symptomDuration: data.intake.symptom_duration || "",
          medicationChanges: data.intake.medication_changes || "",
          historyText: data.intake.history_text || "",
        });
      }
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => { load(); }, [id]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const intakeLink = intakeToken ? `${window.location.origin}/intake/${intakeToken}` : null;
  async function copyIntakeLink() {
    try {
      await navigator.clipboard.writeText(intakeLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Could not copy — the link is: " + intakeLink);
    }
  }

  const readFile = (file) =>
    new Promise((resolve, reject) => {
      const isTextLike = file.type.startsWith("text/") || /\.(txt|md|json|csv)$/i.test(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        if (isTextLike) resolve({ contentText: reader.result });
        else resolve({ contentBase64: reader.result.split(",")[1] });
      };
      reader.onerror = () => reject(new Error("Could not read this file"));
      if (isTextLike) reader.readAsText(file);
      else reader.readAsDataURL(file);
    });

  async function handleUpload(e) {
    e.preventDefault();
    if (!selectedFiles.length) return setError("Select at least one document to upload.");
    setError("");
    setIsUploading(true);
    try {
      for (const file of selectedFiles) {
        const payload = await readFile(file);
        await api(`/visits/${id}/intake/documents`, {
          method: "POST",
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type || "application/octet-stream",
            ...payload,
          }),
        });
      }
      setSelectedFiles([]);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsUploading(false);
    }
  }

  async function handleGenerateSummary(e) {
    e.preventDefault();
    setError("");
    setIsGenerating(true);
    try {
      const result = await api(`/visits/${id}/intake/summary`, {
        method: "POST",
        body: JSON.stringify(form),
      });
      setSummary(result.summary);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsGenerating(false);
    }
  }

  if (error && !visit) return <div className="error-banner">{error}</div>;
  if (!visit) return <p className="muted">Loading…</p>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Pre-visit Intake — {visit.patient_name}</h1>
          <p className="muted">Capture intake on the patient's behalf, or share the secure link so they can fill it in themselves.</p>
        </div>
        <Link to={`/visits/${id}`} className="btn btn-ghost">← Back to visit</Link>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {intakeLink && (
        <div className="card intake-link-card">
          <div className="phase-head">
            <div>
              <strong>Patient intake link</strong>
              <p className="muted">Anyone with this link can submit intake for this visit — share it only with the patient.</p>
            </div>
            <button className="btn btn-primary" onClick={copyIntakeLink}>{copied ? "✓ Copied" : "Copy link"}</button>
          </div>
          <code className="intake-link">{intakeLink}</code>
        </div>
      )}

      <form className="card" onSubmit={handleUpload}>
        <div className="phase-head">
          <h3>1 · Upload documents</h3>
          <span className="muted">Labs, scans, discharge summaries, or old reports.</span>
        </div>
        <label className="upload-zone">
          <span>{selectedFiles.length ? `${selectedFiles.length} file(s) selected` : "Select files"}</span>
          <input type="file" multiple onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))} />
        </label>
        <div className="upload-actions">
          <button className="btn btn-primary" disabled={isUploading || !selectedFiles.length}>
            {isUploading ? "Uploading…" : "Upload files"}
          </button>
        </div>
        {documents.length > 0 && (
          <div className="file-list">
            {documents.map((doc) => (
              <div key={doc.id} className="upload-card">
                <strong>{doc.filename}</strong>
                <span className="muted">{new Date(doc.uploaded_at + "Z").toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        )}
      </form>

      <form className="card form-grid" onSubmit={handleGenerateSummary}>
        <h3 className="span-2">2 · Intake questionnaire</h3>
        <label className="span-2">Current symptoms
          <textarea rows={3} value={form.symptoms} onChange={set("symptoms")} placeholder="Dizziness in the mornings when standing up quickly…" />
        </label>
        <label>Symptom duration
          <input value={form.symptomDuration} onChange={set("symptomDuration")} placeholder="2 weeks" />
        </label>
        <label>Recent medication changes
          <input value={form.medicationChanges} onChange={set("medicationChanges")} placeholder="None" />
        </label>
        <label className="span-2">Relevant history
          <textarea rows={5} value={form.historyText} onChange={set("historyText")} placeholder="Older diseases, prior diagnoses, surgeries, reactions to medication…" />
        </label>
        <div className="span-2">
          <button className="btn btn-primary" disabled={isGenerating || (!documents.length && !form.historyText.trim() && !form.symptoms.trim())}>
            {isGenerating ? "Generating…" : "Save intake & generate doctor brief"}
          </button>
        </div>
      </form>

      {summary && (
        <div className="card summary-card">
          <h3>Doctor-ready brief</h3>
          <MarkdownView content={summary} />
        </div>
      )}
    </div>
  );
}
