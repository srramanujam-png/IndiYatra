// src/components/AppErrorBoundary.jsx — instead of a blank white page, an unexpected error shows a short message
// with a Reload button, and the error is reported to Admin › Errors. An error caused by a new version having been
// deployed (old page, missing JS file) reloads the page once by itself.
import { Component } from "react";
import { reportError, reloadOnceForNewVersion, isChunkLoadError } from "../lib/errorReport";

export default class AppErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) {
    if (isChunkLoadError(error) && reloadOnceForNewVersion(error?.message)) return;
    reportError(error?.message || String(error), `${error?.stack || ""}\n${info?.componentStack || ""}`.slice(0, 2000));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#FDFAF2", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 360, textAlign: "center" }}>
          <p style={{ fontSize: 22, fontWeight: 700, color: "#2b2116", margin: "0 0 8px" }}>Something went wrong</p>
          <p style={{ fontSize: 16, lineHeight: 1.5, color: "#4a3d2e", margin: "0 0 20px" }}>Sorry about that. Please reload the page — your answers so far are saved.</p>
          <button type="button" onClick={() => window.location.reload()}
            style={{ minHeight: 48, padding: "10px 28px", borderRadius: 999, border: 0, background: "#B85C00", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
