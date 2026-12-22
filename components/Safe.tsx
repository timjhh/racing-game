"use client";
// Keeps one broken panel from taking the whole page down. The panel shows a small note with a retry,
// and the error is reported so it can be traced.
import { Component, ReactNode } from "react";

export function reportClientError(where: string, err: unknown) {
  try {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    fetch("/api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ where, message }), keepalive: true }).catch(() => {});
  } catch {}
}

export default class Safe extends Component<{ name: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(err: unknown) {
    reportClientError(this.props.name, err);
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="panel notice small">
        This part of the page hit a snag. <button className="ghost" onClick={() => this.setState({ broken: false })}>Try again</button>
      </div>
    );
  }
}
