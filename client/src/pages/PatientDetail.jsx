import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";

export default function PatientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [patient, setPatient] = useState(null);
  const [visits, setVisits] = useState([]);
  const [showVisitForm, setShowVisitForm] = useState(false);
  const [visitForm, setVisitForm] = useState({ date: "", time: "09:00", reason: "" });
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const [p, allVisits] = await Promise.all([api(`/patients/${id}`), api("/visits")]);
      setPatient(p);
      setVisits(allVisits.filter((v) => String(v.patient_id) === String(id)));
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { load(); }, [id]);

  async function scheduleVisit(e) {
    e.preventDefault();
    setError("");
    try {
      const createdVisit = await api("/visits", {
        method: "POST",
        body: JSON.stringify({
          patient_id: Number(id),
          scheduled_at: `${visitForm.date}T${visitForm.time}:00`,
          reason: visitForm.reason,
        }),
      });
      setShowVisitForm(false);
      setVisitForm({ date: "", time: "09:00", reason: "" });
      navigate(`/visits/${createdVisit.id}/intake`);
    } catch (err) {
      setError(err.message);
    }
  }

  if (error) return <div className="error-banner">{error}</div>;
  if (!patient) return <p className="muted">Loading…</p>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{patient.name}</h1>
          <p className="muted">{patient.dob ? `DOB ${patient.dob}` : "DOB unknown"}{patient.sex ? ` · ${patient.sex}` : ""}{patient.phone ? ` · ${patient.phone}` : ""}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowVisitForm(!showVisitForm)}>
          {showVisitForm ? "Cancel" : "+ Schedule Visit"}
        </button>
      </div>

      {showVisitForm && (
        <form className="card form-grid" onSubmit={scheduleVisit}>
          <label>Date *<input type="date" value={visitForm.date} onChange={(e) => setVisitForm({ ...visitForm, date: e.target.value })} required /></label>
          <label>Time *<input type="time" value={visitForm.time} onChange={(e) => setVisitForm({ ...visitForm, time: e.target.value })} required /></label>
          <label className="span-2">Reason for visit<input value={visitForm.reason} onChange={(e) => setVisitForm({ ...visitForm, reason: e.target.value })} placeholder="Follow-up, new symptoms…" /></label>
          <div className="span-2"><button className="btn btn-primary">Schedule</button></div>
        </form>
      )}

      <div className="detail-grid">
        <div className="card">
          <h3>Conditions</h3>
          {patient.conditions.length ? patient.conditions.map((c) => <span key={c} className="tag">{c}</span>) : <p className="muted">None on record</p>}
        </div>
        <div className="card">
          <h3>Allergies</h3>
          {patient.allergies.length ? patient.allergies.map((a) => <span key={a} className="tag tag-warn">⚠ {a}</span>) : <p className="muted">No known allergies</p>}
        </div>
        <div className="card span-2">
          <h3>Current Medications</h3>
          {patient.medications.length ? (
            <ul>
              {patient.medications.map((m, i) => (
                <li key={i}><strong>{m.name}</strong> {m.dose} — {m.frequency}</li>
              ))}
            </ul>
          ) : <p className="muted">No current medications</p>}
        </div>
        {patient.history && (
          <div className="card span-2">
            <h3>History</h3>
            <p>{patient.history}</p>
          </div>
        )}
      </div>

      <h2>Visits</h2>
      <div className="visit-list">
        {visits.map((v) => (
          <Link to={`/visits/${v.id}`} key={v.id} className="visit-row">
            <div className="visit-time">{new Date(v.scheduled_at).toLocaleDateString()} {new Date(v.scheduled_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
            <div className="visit-main">
              <strong>{v.reason || "Visit"}</strong>
              {v.diagnosis && <span className="muted">{v.diagnosis}</span>}
            </div>
            <span className={`pill pill-${v.status}`}>{v.status}</span>
          </Link>
        ))}
        {visits.length === 0 && <p className="muted">No visits yet.</p>}
      </div>
    </div>
  );
}
