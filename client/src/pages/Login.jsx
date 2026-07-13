import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, setSession } from "../api.js";

export default function Login() {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ email: "", password: "", name: "", specialty: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const path = mode === "login" ? "/auth/login" : "/auth/register";
      const body = mode === "login"
        ? { email: form.email, password: form.password }
        : form;
      const data = await api(path, { method: "POST", body: JSON.stringify(body) });
      setSession(data.token, data.user);
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark large">✚</span>
          <h1>CareBrief</h1>
          <p className="tagline">The right information, to the right person, at the right time.</p>
        </div>
        <form onSubmit={submit}>
          {mode === "register" && (
            <>
              <label>Full name
                <input value={form.name} onChange={set("name")} required placeholder="Dr. Jane Smith" />
              </label>
              <label>Specialty
                <input value={form.specialty} onChange={set("specialty")} placeholder="Internal Medicine" />
              </label>
            </>
          )}
          <label>Email
            <input type="email" value={form.email} onChange={set("email")} required placeholder="you@hospital.org" />
          </label>
          <label>Password
            <input type="password" value={form.password} onChange={set("password")} required minLength={8} />
          </label>
          {error && <div className="error-banner">{error}</div>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <button
          className="btn btn-ghost btn-block"
          onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}
        >
          {mode === "login" ? "New here? Create an account" : "Already registered? Sign in"}
        </button>
        <p className="demo-hint">Demo login: doctor@carebrief.demo / password123</p>
      </div>
    </div>
  );
}
