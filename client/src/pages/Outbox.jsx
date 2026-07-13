import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import MarkdownView from "../components/MarkdownView.jsx";

export default function Outbox() {
  const [emails, setEmails] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/emails").then(setEmails).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error-banner">{error}</div>;
  if (!emails) return <p className="muted">Loading…</p>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Patient Email Outbox</h1>
          <p className="muted">
            Every visit summary delivered to a patient. Emails marked <em>simulated</em> were recorded locally —
            configure SMTP (or Amazon SES in production) to really send them.
          </p>
        </div>
      </div>

      {emails.length === 0 && <p className="muted">No emails yet — generate a patient summary on a visit, then email it.</p>}

      <div className="visit-list">
        {emails.map((e) => (
          <div key={e.id} className="card email-card">
            <button className="email-row" onClick={() => setOpenId(openId === e.id ? null : e.id)}>
              <div className="visit-main">
                <strong>{e.subject}</strong>
                <span className="muted">To {e.patient_name} &lt;{e.to_email}&gt; · {new Date(e.sent_at + "Z").toLocaleString()}</span>
              </div>
              <span className={`pill ${e.status === "sent" ? "pill-completed" : "pill-scheduled"}`}>{e.status}</span>
            </button>
            {openId === e.id && (
              <div className="email-body">
                <MarkdownView content={e.body_markdown} />
                <Link to={`/visits/${e.visit_id}`} className="btn btn-ghost">View visit →</Link>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
