import { useEffect, useMemo, useState } from "react";
import { adminUsersOverview } from "../../lib/auth";

// Admin › Users in the quiz series (16 Dec 2026). Guests (people who played without signing in) are hidden by
// default; their rows have no name or email. A guest who later signs in with Google keeps the same account,
// so their row then shows their name, with the quizzes they played as a guest.
const KIND = { google: "Google", email: "Email", guest: "Guest", unknown: "—" };

function fmtWhen(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
function csvCell(v) { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

export default function SeriesUsersTab({ active, courseId }) {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useState("");
  const [showGuests, setShowGuests] = useState(false);

  useEffect(() => {
    if (!active || rows) return;
    adminUsersOverview(courseId).then(({ data, error }) => {
      if (error) setMsg("Couldn't load users — has 20261216000100_launch_support.sql been run? (" + (error.message || "") + ")");
      setRows(data);
    });
  }, [active, rows, courseId]);

  const counts = useMemo(() => {
    const c = { all: 0, guest: 0, google: 0, email: 0 };
    (rows || []).forEach(r => { c.all++; c[r.kind] = (c[r.kind] || 0) + 1; });
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows || []).filter(r => (showGuests || r.kind !== "guest")
      && (!q || (r.display_name || "").toLowerCase().includes(q) || (r.email || "").toLowerCase().includes(q)));
  }, [rows, search, showGuests]);

  function downloadCsv() {
    const head = ["Name", "Email", "Signed in with", "Role", "Joined", "Last sign-in", "Quizzes finished", "Correct answers"];
    const lines = shown.map(r => [r.display_name, r.email, KIND[r.kind] || r.kind, r.role_name, r.joined_at, r.last_sign_in_at, r.quizzes_finished, r.correct].map(csvCell).join(","));
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "indiyatra-users.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="page-section">
      <div className="page-section-head">
        <div className="page-section-title">Users</div>
        {rows && <div className="page-section-meta">
          {counts.all - counts.guest} signed in ({counts.google} Google, {counts.email} email) · {counts.guest} guests
        </div>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginBottom: 16 }}>
        <input className="admin-search" placeholder="Search by name or email…" value={search} onChange={e => setSearch(e.target.value)} />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.9rem" }}>
          <input type="checkbox" checked={showGuests} onChange={e => setShowGuests(e.target.checked)} /> Show guests
        </label>
        <button type="button" className="btn-outline" onClick={() => setRows(null)}>Refresh</button>
        <button type="button" className="btn-outline" onClick={downloadCsv} disabled={!shown.length}>Download CSV</button>
      </div>
      {msg && <p style={{ color: "var(--color-danger)" }}>{msg}</p>}
      {!rows ? <p style={{ color: "#aaa" }}>Loading…</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Name</th><th>Email</th><th>Signed in with</th><th>Joined</th><th>Last sign-in</th><th>Quizzes finished</th><th>Correct</th></tr></thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.profile_id}>
                  <td style={{ fontWeight: 600 }}>
                    {r.kind === "guest" ? <span style={{ color: "#999" }}>Guest</span> : (r.display_name || <span style={{ color: "#bbb" }}>—</span>)}
                    {r.role_name !== "Learner" && <span className="role-pill admin" style={{ marginLeft: 6 }}>{r.role_name}</span>}
                  </td>
                  <td>{r.email || <span style={{ color: "#bbb" }}>—</span>}</td>
                  <td>{KIND[r.kind] || r.kind}</td>
                  <td style={{ color: "var(--color-text-muted)" }}>{fmtWhen(r.joined_at)}</td>
                  <td style={{ color: "var(--color-text-muted)" }}>{fmtWhen(r.last_sign_in_at)}</td>
                  <td>{r.quizzes_finished}</td>
                  <td>{r.correct}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={7} style={{ textAlign: "center", color: "#aaa", padding: "32px" }}>No users found</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
