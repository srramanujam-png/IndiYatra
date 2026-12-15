import { Fragment, useEffect, useState } from "react";
import { adminClientErrors } from "../../lib/auth";

// Admin › Errors (16 Dec 2026): problems the app ran into on learners' phones, the same message grouped.
// "Reloaded for a new version" is expected for a short while after each update and is not a fault.
function fmtWhen(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export default function ErrorsTab({ active }) {
  const [hours, setHours] = useState(24);
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    adminClientErrors(hours).then(({ data, error }) => {
      if (!live) return;
      setMsg(error ? "Couldn't load errors — has 20261216000100_launch_support.sql been run? (" + (error.message || "") + ")" : "");
      setRows(data);
    });
    return () => { live = false; };
  }, [active, hours, tick]);

  return (
    <div className="page-section">
      <div className="page-section-head">
        <div className="page-section-title">Errors on learners' devices</div>
        {rows && <div className="page-section-meta">{rows.reduce((n, r) => n + Number(r.times), 0)} reports</div>}
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
        <select className="admin-search" style={{ maxWidth: 200 }} value={hours} onChange={e => setHours(Number(e.target.value))}>
          <option value={1}>Last hour</option><option value={6}>Last 6 hours</option>
          <option value={24}>Last 24 hours</option><option value={168}>Last 7 days</option>
        </select>
        <button type="button" className="btn-outline" onClick={() => setTick(x => x + 1)}>Refresh</button>
      </div>
      {msg && <p style={{ color: "var(--color-danger)" }}>{msg}</p>}
      {!rows ? <p style={{ color: "#aaa" }}>Loading…</p> : rows.length === 0 ? <p style={{ color: "var(--color-text-muted)" }}>No errors reported. 🎉</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Error</th><th>Times</th><th>People</th><th>Last seen</th><th>Where</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <Fragment key={i}>
                  <tr onClick={() => setOpen(open === i ? null : i)} style={{ cursor: "pointer" }}>
                    <td style={{ fontWeight: 600, maxWidth: 420, wordBreak: "break-word" }}>{r.message}</td>
                    <td>{r.times}</td><td>{r.people}</td>
                    <td style={{ color: "var(--color-text-muted)" }}>{fmtWhen(r.last_seen)}</td>
                    <td style={{ color: "var(--color-text-muted)" }}>{r.pages || "—"}</td>
                  </tr>
                  {open === i && (
                    <tr><td colSpan={5} style={{ background: "#FCF6E8", fontSize: "0.8rem", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      First seen {fmtWhen(r.first_seen)}{"\n"}{r.sample_agent || ""}{"\n\n"}{r.sample_detail || "(no details)"}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
