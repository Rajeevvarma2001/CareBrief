import { Routes, Route, Navigate, Link, useNavigate, useLocation } from "react-router-dom";
import { getToken, getUser, clearSession } from "./api.js";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Patients from "./pages/Patients.jsx";
import PatientDetail from "./pages/PatientDetail.jsx";
import VisitDetail from "./pages/VisitDetail.jsx";

function RequireAuth({ children }) {
  if (!getToken()) return <Navigate to="/login" replace />;
  return children;
}

function Shell({ children }) {
  const user = getUser();
  const navigate = useNavigate();
  const location = useLocation();
  const logout = () => {
    clearSession();
    navigate("/login");
  };
  const navClass = (path) =>
    location.pathname === path || location.pathname.startsWith(path + "/") ? "nav-link active" : "nav-link";
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark">✚</span> CareBrief
        </Link>
        <nav>
          <Link className={navClass("/")} to="/">Today</Link>
          <Link className={navClass("/patients")} to="/patients">Patients</Link>
        </nav>
        <div className="topbar-right">
          <span className="user-name">{user?.name}</span>
          <button className="btn btn-ghost" onClick={logout}>Sign out</button>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<RequireAuth><Shell><Dashboard /></Shell></RequireAuth>} />
      <Route path="/patients" element={<RequireAuth><Shell><Patients /></Shell></RequireAuth>} />
      <Route path="/patients/:id" element={<RequireAuth><Shell><PatientDetail /></Shell></RequireAuth>} />
      <Route path="/visits/:id" element={<RequireAuth><Shell><VisitDetail /></Shell></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
