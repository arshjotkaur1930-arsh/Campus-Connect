import React from "react";
import { Navigate, useLocation } from "react-router-dom";

export function hasCampusSession() {
  try { return Boolean(localStorage.getItem("campus_frontend_session_v3")); } catch { return false; }
}
export default function ProtectedRoute({ children, adminOnly = false, clubAdminOnly = false }) {
  const location = useLocation();
  if (!hasCampusSession()) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (adminOnly || clubAdminOnly) {
    try {
      const email = localStorage.getItem("campus_frontend_session_v3");
      const db = JSON.parse(localStorage.getItem("campus_frontend_db_v3") || "{}");
      const users = Array.isArray(db.users) ? db.users : Object.values(db.users || {});
      const user = users.find(item => item.email === email);
      const role = String(user?.role || "").toLowerCase();
      if (adminOnly && !["admin", "administrator"].includes(role)) return <Navigate to={role === "club_admin" ? "/club-admin" : "/dashboard"} replace />;
      if (clubAdminOnly && !["club_admin", "admin", "administrator"].includes(role)) return <Navigate to="/dashboard" replace />;
    } catch { return <Navigate to="/dashboard" replace />; }
  }
  return children;
}
