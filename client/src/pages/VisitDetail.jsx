import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import MarkdownView from "../components/MarkdownView.jsx";
import MedicationSchedule from "../components/MedicationSchedule.jsx";

export default function VisitDetail() {
  const { id } = useParams();
  const [visit, setVisit] = useState(null);
  const [error, setError] = useState("");
  const [generating, setGenerating] = useState("");
  const [outcome, setOutcome] = useState({ diagnosis: "", doctor_notes: "", follow_up: "", prescriptionsText: "" });
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [emailStatus, setEmailStatus] = useState("");

  const load = () =>
    api(`/visits/${id}`)
      .then((v) => {
        setVisit(v);
        setOutcome({
          diagnosis: v.diagnosis || "",
          doctor_notes: v.doctor_notes || "",
          follow_up: v.follow_up || "",
          prescriptionsText: (v.prescriptions || [])
            .map((p) => [p.name, p.frequency, p.purpose].filter(Boolean).join(" | "))
            .join("\n"),
        });
      })
      .catch((e) => setError(e.message));

  useEffect(() => { load(); }, [id]);

  const inFlight = useRef(false);
  async function generate(kind) {
    if (inFlight.current) return;
    inFlight.current = true;
    setGenerating(kind);
    setError("");
    try {
      await api(`/visits/${id}/${kind}`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setGenerating("");
    }
  }

  async function emailSummary() {
    if (inFlight.current) return;
    inFlight.current = true;
    setGenerating("email");
    setError("");
    setEmailStatus("");
    try {
      const result = await api(`/visits/${id}/email-summary`, { method: "POST" });
      setEmailStatus(
        result.status === "sent"
          ? `Sent to ${result.to_email}`
          : `Recorded in the outbox for ${result.to_email} (simulated — configure SMTP to really send)`
      );
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setGenerating("");
    }
  }

  const intakeLink = visit?.intake_token ? `${window.location.origin}/intake/${visit.intake_token}` : null;
  async function copyIntakeLink() {
    try {
      await navigator.clipboard.writeText(intakeLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Could not copy — the link is: " + intakeLink);
    }
  }

  async function saveOutcome(e) {
    e.preventDefault();
    setError("");
    try {
      const prescriptions = outcome.prescriptionsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [name, frequency, purpose] = line.split("|").map((s) => s.trim());
          return { name, frequency: frequency || "as directed", purpose: purpose || "" };
        });
      await api(`/visits/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          diagnosis: outcome.diagnosis,
          doctor_notes: outcome.doctor_notes,
          follow_up: outcome.follow_up,
          prescriptions,
          status: "completed",
        }),
      });
      setEditing(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !visit) return <div className="error-banner">{error}</div>;
  if (!visit) return <p className="muted">Loading…</p>;

  const clinicalBriefs = visit.briefs.filter((b) => b.type === "clinical_brief");
  const patientSummaries = visit.briefs.filter((b) => b.type === "patient_summary");

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Visit — {visit.patient_name}</h1>
          <p className="muted">
            {new Date(visit.scheduled_at).toLocaleString()} · {visit.doctor_name} ·{" "}
            <Link to={`/patients/${visit.patient_id}`}>View patient record</Link>
          </p>
        </div>
        <span className={`pill pill-${visit.status}`}>{visit.status}</span>
      </div>

      {visit.reason && <p className="visit-reason"><strong>Reason:</strong> {visit.reason}</p>}
      {error && <div className="error-banner">{error}</div>}

      <section className="phase-section">
        <div className="phase-head">
          <h2>1 · Before the Consultation</h2>
          <div className="page-actions">
            {intakeLink && (
              <button className="btn" onClick={copyIntakeLink}>
                {copied ? "✓ Link copied" : "Copy patient intake link"}
              </button>
            )}
            <Link to={`/visits/${id}/intake`} className="btn">Staff intake view</Link>
            <button className="btn btn-primary" onClick={() => generate("brief")} disabled={!!generating}>
              {generating === "brief" ? "Generating…" : "Generate Clinical Brief"}
            </button>
          </div>
        </div>
        <p className="muted">
          Send the patient their secure intake link, then generate a one-page AI brief — history, intake answers,
          uploaded documents, and risks worth noticing.
        </p>

        {visit.intake ? (
          <div className="card intake-card">
            <div className="brief-meta">
              Patient intake submitted {new Date(visit.intake.updated_at + "Z").toLocaleString()}
              {visit.intake_documents?.length ? ` · ${visit.intake_documents.length} document(s): ${visit.intake_documents.map((d) => d.filename).join(", ")}` : ""}
            </div>
            {visit.intake.symptoms && <p><strong>Symptoms:</strong> {visit.intake.symptoms}{visit.intake.symptom_duration ? ` (${visit.intake.symptom_duration})` : ""}</p>}
            {visit.intake.medication_changes && <p><strong>Medication changes:</strong> {visit.intake.medication_changes}</p>}
            {visit.intake.history_text && <p><strong>Patient note:</strong> {visit.intake.history_text}</p>}
            {visit.intake.summary && (
              <details>
                <summary>AI intake summary</summary>
                <MarkdownView content={visit.intake.summary} />
              </details>
            )}
          </div>
        ) : (
          <p className="muted">No patient intake yet — copy the intake link above and share it with the patient.</p>
        )}

        {clinicalBriefs.map((b) => (
          <div key={b.id} className="card brief-card">
            <div className="brief-meta">Generated {new Date(b.created_at + "Z").toLocaleString()} · {b.generated_by}</div>
            <MarkdownView content={b.content} />
          </div>
        ))}
      </section>

      <section className="phase-section">
        <div className="phase-head">
          <h2>2 · Record the Consultation</h2>
          {!editing && <button className="btn" onClick={() => setEditing(true)}>{visit.diagnosis ? "Edit outcome" : "Record outcome"}</button>}
        </div>
        {editing ? (
          <form className="card form-grid" onSubmit={saveOutcome}>
            <label className="span-2">Diagnosis<input value={outcome.diagnosis} onChange={(e) => setOutcome({ ...outcome, diagnosis: e.target.value })} /></label>
            <label className="span-2">Notes<textarea rows={4} value={outcome.doctor_notes} onChange={(e) => setOutcome({ ...outcome, doctor_notes: e.target.value })} /></label>
            <label className="span-2">
              Prescriptions (one per line: name | frequency | purpose)
              <textarea rows={3} value={outcome.prescriptionsText} onChange={(e) => setOutcome({ ...outcome, prescriptionsText: e.target.value })} placeholder="Amoxicillin | 500mg three times daily | treats the infection" />
            </label>
            <label className="span-2">Follow-up instructions<input value={outcome.follow_up} onChange={(e) => setOutcome({ ...outcome, follow_up: e.target.value })} /></label>
            <div className="span-2">
              <button className="btn btn-primary">Save & mark completed</button>{" "}
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        ) : visit.diagnosis || visit.doctor_notes ? (
          <div className="card">
            {visit.diagnosis && <p><strong>Diagnosis:</strong> {visit.diagnosis}</p>}
            {visit.doctor_notes && <p><strong>Notes:</strong> {visit.doctor_notes}</p>}
            {visit.prescriptions.length > 0 && (
              <>
                <strong>Prescriptions:</strong>
                <ul>{visit.prescriptions.map((p, i) => <li key={i}>{p.name} — {p.frequency}{p.purpose ? ` (${p.purpose})` : ""}</li>)}</ul>
              </>
            )}
            {visit.follow_up && <p><strong>Follow-up:</strong> {visit.follow_up}</p>}
          </div>
        ) : (
          <p className="muted">No outcome recorded yet.</p>
        )}
      </section>

      <section className="phase-section">
        <div className="phase-head">
          <h2>3 · After the Consultation</h2>
          <div className="page-actions">
            <button
              className="btn btn-primary"
              onClick={() => generate("summary")}
              disabled={!!generating || (!visit.diagnosis && !visit.doctor_notes)}
              title={!visit.diagnosis && !visit.doctor_notes ? "Record the outcome first" : ""}
            >
              {generating === "summary" ? "Generating…" : "Generate Patient Summary"}
            </button>
            <button
              className="btn"
              onClick={emailSummary}
              disabled={!!generating || patientSummaries.length === 0}
              title={patientSummaries.length === 0 ? "Generate the patient summary first" : ""}
            >
              {generating === "email" ? "Sending…" : "✉ Email to patient"}
            </button>
          </div>
        </div>
        <p className="muted">A plain-English summary the patient can actually understand — then deliver it straight to their inbox.</p>

        {emailStatus && <div className="success-banner">✓ {emailStatus} · <Link to="/outbox">View outbox</Link></div>}
        {visit.emails?.length > 0 && !emailStatus && (
          <p className="muted">
            Last emailed {new Date(visit.emails[0].sent_at + "Z").toLocaleString()} to {visit.emails[0].to_email} ({visit.emails[0].status}).
          </p>
        )}

        {visit.prescriptions.length > 0 && patientSummaries.length > 0 && (
          <div className="card">
            <MedicationSchedule prescriptions={visit.prescriptions} />
          </div>
        )}

        {patientSummaries.map((b) => (
          <div key={b.id} className="card brief-card summary-card">
            <div className="brief-meta">Generated {new Date(b.created_at + "Z").toLocaleString()} · {b.generated_by}</div>
            <MarkdownView content={b.content} />
          </div>
        ))}
      </section>
    </div>
  );
}
