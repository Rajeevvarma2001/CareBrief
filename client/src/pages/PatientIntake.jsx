import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api.js";

// Public patient-facing intake page, reached via the secure per-visit link —
// no account or login required.
export default function PatientIntake() {
  const { token } = useParams();
  const [visit, setVisit] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [form, setForm] = useState({ symptoms: "", symptomDuration: "", medicationChanges: "", historyText: "" });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = async () => {
    try {
      const data = await api(`/intake/${token}`);
      setVisit(data.visit);
      setDocuments(data.documents || []);
      if (data.intake) {
        setSubmitted(true);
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

  useEffect(() => { load(); }, [token]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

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
    if (!selectedFiles.length) return setError("Please choose at least one file.");
    setError("");
    setIsUploading(true);
    try {
      for (const file of selectedFiles) {
        const payload = await readFile(file);
        await api(`/intake/${token}/documents`, {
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

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await api(`/intake/${token}/submit`, { method: "POST", body: JSON.stringify(form) });
      setSubmitted(true);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (error && !visit) {
    return (
      <div className="public-page">
        <div className="login-card"><div className="error-banner">{error}</div></div>
      </div>
    );
  }
  if (!visit) return <div className="public-page"><p className="muted">Loading…</p></div>;

  return (
    <div className="public-page">
      <div className="public-card">
        <div className="login-brand">
          <span className="brand-mark large">✚</span>
          <h1>Before your visit</h1>
          <p className="tagline">
            Hello {visit.patient_name} — your appointment with {visit.doctor_name} is on{" "}
            {new Date(visit.scheduled_at).toLocaleString([], { dateStyle: "long", timeStyle: "short" })}.
            Sharing your history now means less time repeating it in the room.
          </p>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {submitted && (
          <div className="success-banner">
            ✓ Your intake has been shared with {visit.doctor_name}. You can still update it below before your visit.
          </div>
        )}

        <form className="card" onSubmit={handleUpload}>
          <h3>1 · Upload documents (optional)</h3>
          <p className="muted">Labs, scans, discharge summaries, or reports from other hospitals.</p>
          <label className="upload-zone">
            <span>{selectedFiles.length ? `${selectedFiles.length} file(s) selected` : "Choose files"}</span>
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

        <form className="card form-grid" onSubmit={handleSubmit}>
          <h3 className="span-2">2 · A few quick questions</h3>
          <label className="span-2">What symptoms are you experiencing?
            <textarea rows={3} value={form.symptoms} onChange={set("symptoms")} placeholder="Example: dizziness in the mornings, especially when standing up quickly" />
          </label>
          <label>How long has this been going on?
            <input value={form.symptomDuration} onChange={set("symptomDuration")} placeholder="2 weeks" />
          </label>
          <label>Any recent medication changes?
            <input value={form.medicationChanges} onChange={set("medicationChanges")} placeholder="None / started a new supplement…" />
          </label>
          <label className="span-2">Anything else your doctor should know?
            <textarea rows={4} value={form.historyText} onChange={set("historyText")} placeholder="Past diagnoses, surgeries, allergies, family history, reactions to medication…" />
          </label>
          <div className="span-2">
            <button className="btn btn-primary btn-block" disabled={isSubmitting}>
              {isSubmitting ? "Submitting…" : submitted ? "Update my intake" : "Submit to my doctor"}
            </button>
          </div>
        </form>

        <p className="demo-hint">Your information is only shared with your care team.</p>
      </div>
    </div>
  );
}
