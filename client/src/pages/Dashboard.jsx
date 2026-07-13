import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";

export default function Dashboard() {
  const [visits, setVisits] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/visits").then(setVisits).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error-banner">{error}</div>;
  if (!visits) return <p className="muted">Loading…</p>;

  const today = new Date().toISOString().slice(0, 10);
  const todays = visits.filter((v) => v.scheduled_at.startsWith(today));
  const upcoming = visits.filter((v) => v.status === "scheduled" && !v.scheduled_at.startsWith(today));
  const completed = visits.filter((v) => v.status === "completed");

  const VisitRow = ({ v }) => (
    <Link to={`/visits/${v.id}`} className="visit-row">
      <div className="visit-time">{new Date(v.scheduled_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
      <div className="visit-main">
        <strong>{v.patient_name}</strong>
        <span className="muted">{v.reason || "No reason recorded"}</span>
      </div>
      <span className={`pill pill-${v.status}`}>{v.status}</span>
    </Link>
  );

  return (
    <div>
      <div className="page-head">
        <h1>Today's Schedule</h1>
        <p className="muted">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
      </div>

      {todays.length === 0 && <p className="muted">No visits scheduled for today.</p>}
      <div className="visit-list">{todays.map((v) => <VisitRow key={v.id} v={v} />)}</div>

      {upcoming.length > 0 && (
        <>
          <h2>Upcoming</h2>
          <div className="visit-list">{upcoming.map((v) => <VisitRow key={v.id} v={v} />)}</div>
        </>
      )}

      {completed.length > 0 && (
        <>
          <h2>Recently Completed</h2>
          <div className="visit-list">{completed.slice(0, 5).map((v) => <VisitRow key={v.id} v={v} />)}</div>
        </>
      )}
    </div>
  );
}
