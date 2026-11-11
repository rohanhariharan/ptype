import { useEffect, useState } from "react";
import { Cancel01Icon, Mail01Icon, WebhookIcon } from "@hugeicons/core-free-icons";
import { api } from "../lib/api";
import Icon from "../components/Icon";
import type { Connector, ConnectorEvent, ConnectorKind, EmailConnectorConfig } from "../lib/types";

const KINDS: Array<{ id: ConnectorKind; name: string; hint: string }> = [
  { id: "slack", name: "Slack", hint: "Incoming webhook from hooks.slack.com" },
  { id: "discord", name: "Discord", hint: "Channel webhook URL from discord.com" },
  { id: "webhook", name: "Webhook", hint: "Any HTTPS endpoint that accepts JSON" },
  { id: "email", name: "Email", hint: "Send through your SMTP server" },
];

interface Draft {
  id?: string;
  kind: ConnectorKind;
  name: string;
  url: string;
  events: ConnectorEvent[];
  enabled: boolean;
  config: EmailConnectorConfig;
}

function blank(kind: ConnectorKind = "slack"): Draft {
  return {
    kind,
    name: "",
    url: "",
    events: ["run_done", "run_error"],
    enabled: true,
    config: {
      host: "",
      port: 587,
      secure: false,
      user: "",
      pass: "",
      from: "",
      to: "",
      imapHost: "",
      imapPort: 993,
      imapSecure: true,
    },
  };
}

function ConnectorMark({ connector }: { connector: Connector }) {
  if (connector.kind === "slack") {
    return (
      <svg viewBox="0 0 122.8 122.8" width="24" height="24" aria-hidden="true" focusable="false">
        <path fill="#E01E5A" d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9v12.9z" />
        <path fill="#E01E5A" d="M32.3 77.6c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V77.6z" />
        <path fill="#36C5F0" d="M45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9H45.2z" />
        <path fill="#36C5F0" d="M45.2 32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9h32.3z" />
        <path fill="#2EB67D" d="M97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97V45.2z" />
        <path fill="#2EB67D" d="M90.5 45.2c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9v32.3z" />
        <path fill="#ECB22E" d="M77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97h12.9z" />
        <path fill="#ECB22E" d="M77.6 90.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H77.6z" />
      </svg>
    );
  }
  if (connector.kind === "discord") {
    return (
      <svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true" focusable="false">
        <path
          fill="#5865F2"
          d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.1 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.011c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.01c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.419 0 1.334-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"
        />
      </svg>
    );
  }
  if (connector.kind === "email") {
    const identity = `${connector.config?.host ?? ""} ${connector.config?.user ?? ""} ${connector.config?.from ?? ""}`.toLowerCase();
    if (identity.includes("gmail") || identity.includes("googlemail")) {
      return (
        <svg viewBox="0 0 48 48" width="25" height="25" aria-hidden="true" focusable="false">
          <path fill="#4caf50" d="M45 16.2l-5 2.75-5 4.75V40h7a3 3 0 0 0 3-3V16.2z" />
          <path fill="#ffc107" d="M3 16.2l3.614 1.71L13 23.7V40H6a3 3 0 0 1-3-3V16.2z" />
          <polygon fill="#e53935" points="35 11.2 24 19.45 13 11.2 12 17 13 23.7 24 31.95 35 23.7 36 17" />
          <path fill="#c62828" d="M3 12.298V16.2l10 7.5V11.2L9.876 8.859C9.132 8.301 8.228 8 7.298 8h0C4.924 8 3 9.924 3 12.298z" />
          <path fill="#fbc02d" d="M45 12.298V16.2l-10 7.5V11.2l3.124-2.341C38.868 8.301 39.772 8 40.702 8h0C43.076 8 45 9.924 45 12.298z" />
        </svg>
      );
    }
    return (
      <span style={{ color: "#4a7dd6", display: "inline-flex" }}>
        <Icon icon={Mail01Icon} size={24} />
      </span>
    );
  }
  return (
    <Icon icon={WebhookIcon} size={23} />
  );
}

function hostOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}`;
  } catch {
    return url;
  }
}

export default function Connectors() {
  const [list, setList] = useState<Connector[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void api
      .connectors()
      .then((r) => setList(r.connectors))
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  function startNew(kind: ConnectorKind = "slack") {
    setDraft(blank(kind));
    setErr(null);
    setNote(null);
  }

  function startEdit(connector: Connector) {
    setDraft({
      id: connector.id,
      kind: connector.kind,
      name: connector.name,
      url: connector.url,
      events: connector.events.length ? connector.events : ["run_done", "run_error"],
      enabled: connector.enabled,
      config: connector.config ?? {
        host: "",
        port: 587,
        secure: false,
        user: "",
        pass: "",
        from: "",
        to: "",
        imapHost: "",
        imapPort: 993,
        imapSecure: true,
      },
    });
    setErr(null);
    setNote(null);
  }

  async function save() {
    if (!draft) return;
    if (!draft.name.trim()) {
      setErr("Give this connector a name.");
      return;
    }
    if (draft.kind !== "email" && !draft.url.trim()) {
      setErr("Paste the webhook URL.");
      return;
    }
    setBusy(true);
    setErr(null);
    setNote(null);
    try {
      const result = await api.saveConnector({
        id: draft.id,
        kind: draft.kind,
        name: draft.name.trim(),
        url: draft.url.trim(),
        events: draft.events,
        enabled: draft.enabled,
        config: draft.kind === "email" ? draft.config : undefined,
      });
      setList(result.connectors);
      setDraft(null);
      setNote("Connector saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(connector: Connector) {
    if (!window.confirm(`Delete “${connector.name}”?`)) return;
    setBusy(true);
    setErr(null);
    try {
      const result = await api.deleteConnector(connector.id);
      setList(result.connectors);
      if (draft?.id === connector.id) setDraft(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function test(connector: Connector) {
    setTesting(connector.id);
    setErr(null);
    setNote(null);
    try {
      await api.testConnector(connector.id);
      setNote(`Test sent to ${connector.name}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(null);
    }
  }

  async function checkInbox(connector: Connector) {
    setReading(connector.id);
    setErr(null);
    setNote(null);
    try {
      const result = await api.readInbox(connector.id, { limit: 5 });
      const messages = result.messages;
      if (!messages.length) {
        setNote("Inbox is empty.");
      } else {
        setNote(
          `${messages.length} recent message${messages.length === 1 ? "" : "s"}: ${messages
            .map((message) => message.subject)
            .join(" · ")
            .slice(0, 200)}`,
        );
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(null);
    }
  }

  async function toggleEnabled(connector: Connector) {    setBusy(true);
    setErr(null);
    setNote(null);
    try {
      const result = await api.saveConnector({
        id: connector.id,
        kind: connector.kind,
        name: connector.name,
        url: connector.url,
        events: connector.events,
        enabled: !connector.enabled,
        config: connector.config,
      });
      setList(result.connectors);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function toggleEvent(event: ConnectorEvent) {
    setDraft((current) => {
      if (!current) return current;
      const events = current.events.includes(event)
        ? current.events.filter((item) => item !== event)
        : [...current.events, event];
      return { ...current, events };
    });
  }

  const kind = draft ? KINDS.find((item) => item.id === draft.kind) : undefined;

  return (
    <div className="page-inner stack">
      <div className="toolbar">
        <h1 className="page-title">Connectors</h1>
        <span className="faint" style={{ fontSize: 12 }}>{list.length} configured</span>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="btn btn-primary btn-sm" onClick={() => startNew()}>New connector</button>
      </div>

      <p className="faint" style={{ fontSize: 12.5, lineHeight: 1.55, maxWidth: 720 }}>
        Send run updates and agent messages to Slack, Discord, Email or any webhook.
      </p>

      {err ? <div className="panel pad" style={{ color: "var(--ember)" }}>{err}</div> : null}
      {note ? <div className="panel pad" style={{ color: "var(--r3)" }}>{note}</div> : null}

      {loading ? (
        <p className="faint">reading connectors…</p>
      ) : (
        <>
          {list.length === 0 ? (
            <p className="faint" style={{ fontSize: 12.5, lineHeight: 1.6, maxWidth: 640 }}>
              No connectors yet. Add Slack, Discord, Email or a webhook to send run updates and agent messages.
            </p>
          ) : null}
          <div className="connectors-grid">
            {list.map((connector) => (
              <article
                className="connector-card"
                key={connector.id}
                role="button"
                tabIndex={0}
                title={connector.kind === "email"
                  ? `${connector.config?.to ?? "no recipient"} via ${connector.config?.host ?? "SMTP"}`
                  : hostOf(connector.url)}
                onClick={() => startEdit(connector)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    startEdit(connector);
                  }
                }}
              >
                <span className="connector-mark"><ConnectorMark connector={connector} /></span>
                <h3 className="connector-name" title={connector.name}>{connector.name}</h3>
                <button
                  type="button"
                  className={`switch connector-switch ${connector.enabled ? "on" : ""}`}
                  aria-label={`${connector.enabled ? "Disable" : "Enable"} ${connector.name}`}
                  aria-pressed={connector.enabled}
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleEnabled(connector);
                  }}
                >
                  <span className="switch-knob" />
                </button>
              </article>
            ))}
            <button type="button" className="connector-card connector-card-new" onClick={() => startNew()}>
              <span className="connector-card-plus" aria-hidden="true">+</span>
              <span>New connector</span>
            </button>
          </div>
        </>
      )}

      {draft ? (
        <div className="modal-backdrop" onMouseDown={() => setDraft(null)}>
          <div className="modal panel connector-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{draft.id ? "Edit connector" : "New connector"}</h2>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn-icon" onClick={() => setDraft(null)} aria-label="Close connector">
                <Icon icon={Cancel01Icon} size={16} />
              </button>
            </div>

            <div className="connector-form">
              {err ? <span style={{ color: "var(--ember)", fontSize: 12 }}>{err}</span> : null}

              <label className="skill-label" htmlFor="connector-kind">Kind</label>
              <select
                id="connector-kind"
                className="input"
                value={draft.kind}
                onChange={(e) => setDraft((current) => current ? { ...current, kind: e.target.value as ConnectorKind } : current)}
              >
                {KINDS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              {kind ? <span className="faint" style={{ fontSize: 11 }}>{kind.hint}</span> : null}

              <label className="skill-label" htmlFor="connector-name">Name</label>
              <input
                id="connector-name"
                className="input"
                value={draft.name}
                onChange={(e) => setDraft((current) => current ? { ...current, name: e.target.value } : current)}
                placeholder="team slack"
              />

              {draft.kind === "email" ? (
                <>
                  <div className="connector-field-row">
                    <label className="connector-field">
                      <span className="skill-label">SMTP host</span>
                      <input
                        className="input mono"
                        value={draft.config.host}
                        onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, host: e.target.value } } : current)}
                        placeholder="smtp.example.com"
                      />
                    </label>
                    <label className="connector-field connector-field-port">
                      <span className="skill-label">Port</span>
                      <input
                        className="input mono"
                        type="number"
                        value={draft.config.port}
                        onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, port: Number(e.target.value) } } : current)}
                      />
                    </label>
                  </div>
                  <label className="connector-check">
                    <input
                      type="checkbox"
                      checked={draft.config.secure}
                      onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, secure: e.target.checked } } : current)}
                    />
                    <span>Use TLS (port 465)</span>
                  </label>
                  <label className="connector-field">
                    <span className="skill-label">Username</span>
                    <input
                      className="input mono"
                      value={draft.config.user}
                      onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, user: e.target.value } } : current)}
                      placeholder="you@example.com"
                    />
                  </label>
                  <label className="connector-field">
                    <span className="skill-label">Password</span>
                    <input
                      className="input mono"
                      type="password"
                      value={draft.config.pass}
                      onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, pass: e.target.value } } : current)}
                    />
                  </label>
                  <div className="connector-field-row">
                    <label className="connector-field">
                      <span className="skill-label">From</span>
                      <input
                        className="input mono"
                        value={draft.config.from}
                        onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, from: e.target.value } } : current)}
                        placeholder="typecode@example.com"
                      />
                    </label>
                    <label className="connector-field">
                      <span className="skill-label">To</span>
                      <input
                        className="input mono"
                        value={draft.config.to}
                        onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, to: e.target.value } } : current)}
                        placeholder="you@example.com"
                      />
                    </label>
                  </div>
                  <span className="skill-label">Read mail (IMAP)</span>
                  <span className="faint" style={{ fontSize: 11 }}>
                    Optional. Gmail uses imap.gmail.com:993. Leave the host blank to send only.
                  </span>
                  <div className="connector-field-row">
                    <label className="connector-field">
                      <span className="skill-label">IMAP host</span>
                      <input
                        className="input mono"
                        value={draft.config.imapHost ?? ""}
                        onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, imapHost: e.target.value } } : current)}
                        placeholder="imap.gmail.com"
                      />
                    </label>
                    <label className="connector-field connector-field-port">
                      <span className="skill-label">Port</span>
                      <input
                        className="input mono"
                        type="number"
                        value={draft.config.imapPort ?? 993}
                        onChange={(e) => setDraft((current) => current ? { ...current, config: { ...current.config, imapPort: Number(e.target.value) } } : current)}
                      />
                    </label>
                  </div>
                </>
              ) : (
                <>
                  <label className="skill-label" htmlFor="connector-url">Webhook URL</label>
                  <input
                    id="connector-url"
                    className="input mono"
                    value={draft.url}
                    onChange={(e) => setDraft((current) => current ? { ...current, url: e.target.value } : current)}
                    placeholder={draft.kind === "slack" ? "https://hooks.slack.com/services/…" : draft.kind === "discord" ? "https://discord.com/api/webhooks/…" : "https://example.com/webhook"}
                    spellCheck={false}
                  />
                </>
              )}

              <span className="skill-label">Notify me when</span>
              <div className="connector-events-row">
                <label className="connector-check">
                  <input type="checkbox" checked={draft.events.includes("run_done")} onChange={() => toggleEvent("run_done")} />
                  <span>a run finishes</span>
                </label>
                <label className="connector-check">
                  <input type="checkbox" checked={draft.events.includes("run_error")} onChange={() => toggleEvent("run_error")} />
                  <span>a run fails</span>
                </label>
              </div>

              <label className="connector-check">
                <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft((current) => current ? { ...current, enabled: e.target.checked } : current)} />
                <span>Enabled</span>
              </label>

              <div className="connector-form-actions">
                {draft.id ? (
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const existing = list.find((item) => item.id === draft.id);
                      if (existing) void remove(existing);
                    }}
                    disabled={busy}
                  >
                    Delete
                  </button>
                ) : null}
                {draft.id ? (
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const existing = list.find((item) => item.id === draft.id);
                      if (existing) void test(existing);
                    }}
                    disabled={busy || testing !== null}
                  >
                    {testing !== null ? "Sending…" : "Test"}
                  </button>
                ) : null}
                {draft.kind === "email" && draft.id ? (
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const existing = list.find((item) => item.id === draft.id);
                      if (existing) void checkInbox(existing);
                    }}
                    disabled={busy || reading !== null}
                  >
                    {reading === draft.id ? "Reading…" : "Check inbox"}
                  </button>
                ) : null}
                <span className="spacer" style={{ flex: 1 }} />
                <button className="btn btn-sm" onClick={() => setDraft(null)} disabled={busy}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={busy}>
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
