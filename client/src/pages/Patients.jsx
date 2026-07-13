import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";

const EMPTY = { name: "", dob: "", sex: "", phone: "", email: "", allergiesText: "", conditionsText: "", history: "" };

export default function Patients() {
  const [patients, setPatients] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");

  const load = () => api("/patients").then(setPatients).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      await api("/patients", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          dob: form.dob || null,
          sex: form.sex || null,
          phone: form.phone || null,
          email: form.email || null,
          allergies: form.allergiesText.split(",").map((s) => s.trim()).filter(Boolean),
          conditions: form.conditionsText.split(",").map((s) => s.trim()).filter(Boolean),
          history: form.history || null,
        }),
      });
      setForm(EMPTY);
      setShowForm(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!patients) return <p className="muted">Loading…</p>;

  return (
    <div>
      <div className="page-head">
        <h1>Patients</h1>
        <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
          {showForm ? "Cancel" : "+ New Patient"}
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {showForm && (
        <form className="card form-grid" onSubmit={submit}>
          <label>Name *<input value={form.name} onChange={set("name")} required /></label>
          <label>Date of birth<input type="date" value={form.dob} onChange={set("dob")} /></label>
          <label>Sex
            <select value={form.sex} onChange={set("sex")}>
              <option value="">—</option>
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </select>
          </label>
          <label>Phone<input value={form.phone} onChange={set("phone")} /></label>
          <label>Email<input type="email" value={form.email} onChange={set("email")} /></label>
          <label>Allergies (comma-separated)<input value={form.allergiesText} onChange={set("allergiesText")} placeholder="Penicillin, Latex" /></label>
          <label>Conditions (comma-separated)<input value={form.conditionsText} onChange={set("conditionsText")} placeholder="Hypertension" /></label>
          <label className="span-2">Medical history<textarea rows={3} value={form.history} onChange={set("history")} /></label>
          <div className="span-2"><button className="btn btn-primary">Save patient</button></div>
        </form>
      )}

      <div className="card-list">
        {patients.map((p) => (
          <Link key={p.id} to={`/patients/${p.id}`} className="card patient-card">
            <strong>{p.name}</strong>
            <span className="muted">{p.dob ? `DOB ${p.dob}` : "DOB unknown"}{p.sex ? ` · ${p.sex}` : ""}</span>
            <div className="tag-row">
              {p.conditions.map((c) => <span key={c} className="tag">{c}</span>)}
              {p.allergies.map((a) => <span key={a} className="tag tag-warn">⚠ {a}</span>)}
            </div>
          </Link>
        ))}
        {patients.length === 0 && <p className="muted">No patients yet — add your first one.</p>}
      </div>
    </div>
  );
}
