import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { AuthPoll, AuthResp, BillingResp, DeviceStart } from "../lib/types";

const NEW_APP_URL = "https://github.com/settings/applications/new";

const PLAN_LABEL: Record<string, string> = { base: "Base", spark: "Spark", pro: "Pro" };

/** Sign in with GitHub via the OAuth device flow. The engine brokers the
 *  handshake and keeps the token in the local ledger; this is just the surface. */
export default function Account({
  auth,
  onChanged,
  onClose,
}: {
  auth: AuthResp | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [device, setDevice] = useState<DeviceStart | null>(null);
  const [status, setStatus] = useState<AuthPoll["status"]>("pending");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientInput, setClientInput] = useState("");
  const [copied, setCopied] = useState("");
  const [billing, setBilling] = useState<BillingResp | null>(null);
  const [licenseInput, setLicenseInput] = useState("");

  const account = auth?.account ?? null;
  const github = auth?.providers.find((p) => p.id === "github") ?? null;
  const configured = github?.configured ?? false;
  const license = billing?.license ?? null;

  const loadBilling = useCallback(() => {
    void api.billing().then(setBilling).catch(() => {});
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Poll GitHub on the device flow's cadence until the user authorizes.
  useEffect(() => {
    if (!device) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const r = await api.authPoll();
        if (stop) return;
        if (r.status === "complete") {
          setStatus("complete");
          onChanged();
          return;
        }
        if (r.status === "pending" || r.status === "slow_down") {
          setStatus(r.status);
          timer = window.setTimeout(() => void tick(), (r.interval ?? device.interval ?? 5) * 1000);
          return;
        }
        setStatus(r.status);
        setError(r.error ?? (r.status === "denied" ? "You declined the request on GitHub." : "The code expired — start again."));
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : String(e));
      }
    };
    timer = window.setTimeout(() => void tick(), (device.interval ?? 5) * 1000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [device, onChanged]);

  function copy(text: string, tag: string) {
    void navigator.clipboard?.writeText(text);
    setCopied(tag);
    setTimeout(() => setCopied(""), 1200);
  }

  async function start() {
    setError(null);
    setBusy(true);
    try {
      const d = await api.authStart();
      setDevice(d);
      setStatus("pending");
      void api.authOpen().catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveClient() {
    setError(null);
    setBusy(true);
    try {
      await api.setAuthConfig(clientInput);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await api.authSignOut();
      setDevice(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function upgrade(plan: string) {
    setError(null);
    setBusy(true);
    try {
      await api.openCheckout(plan, account?.login);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function applyLicense() {
    setError(null);
    setBusy(true);
    try {
      const r = await api.setLicense(licenseInput.trim());
      setBilling((b) => (b ? { ...b, license: r.license } : b));
      setLicenseInput("");
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeLicense() {
    setError(null);
    setBusy(true);
    try {
      const r = await api.clearLicense();
      setBilling((b) => (b ? { ...b, license: r.license } : b));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Account</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal-body">
          {account ? (
            <div className="acct-card">
              {account.avatar ? (
                <img className="acct-avatar lg" src={account.avatar} alt="" />
              ) : (
                <span className="acct-avatar lg fallback">{account.login.slice(0, 1).toUpperCase()}</span>
              )}
              <div className="grow">
                <div className="acct-name">{account.name}</div>
                <div className="acct-login">@{account.login} · {account.provider}</div>
              </div>
              <span className="pill ok">{PLAN_LABEL[account.plan] ?? account.plan}</span>
            </div>
          ) : (
            <div className="acct-card">
              <span className="acct-avatar lg fallback">…</span>
              <div className="grow">
                <div className="acct-name">Not signed in</div>
                <div className="acct-login">Sign in to link this box to your ptype account.</div>
              </div>
            </div>
          )}

          <div className="hr" />

          <div className="set-block">
            <span className="kicker">Plan</span>
            {license?.present ? (
              <>
                <div className="set-note">
                  {PLAN_LABEL[license.plan ?? ""] ?? license.plan ?? "License"} key on file
                  {license.sub ? ` for ${license.sub}` : ""}
                  {license.exp ? ` · renews ${new Date(license.exp * 1000).toLocaleDateString()}` : ""}.
                </div>
                <div className="set-row">
                  <button className="btn btn-sm" disabled={busy} onClick={() => void removeLicense()}>
                    Remove license key
                  </button>
                </div>
              </>
            ) : billing ? (
              <>
                <div className="set-note">
                  You're on Base — plugins and Pips are limited. Upgrade for plugins and more Pips.
                </div>
                <div className="set-row" style={{ flexWrap: "wrap" }}>
                  {billing.plans.map((p) => (
                    <button
                      key={p.id}
                      className={`btn btn-sm${p.featured ? " btn-primary" : ""}`}
                      disabled={busy || !p.checkout}
                      title={p.checkout || "checkout link not configured yet"}
                      onClick={() => void upgrade(p.id)}
                    >
                      {p.name} · {p.price}/mo
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            <div className="set-row">
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 220, fontSize: 12.5 }}
                placeholder="Paste a license key (PT1-…)"
                value={licenseInput}
                onChange={(e) => setLicenseInput(e.target.value)}
                aria-label="license key"
              />
              <button className="btn btn-primary btn-sm" disabled={busy || !licenseInput.trim()} onClick={() => void applyLicense()}>
                Apply
              </button>
            </div>
          </div>

          {account ? (
            <div className="set-block">
              <span className="kicker">Session</span>
              <div className="set-note">
                Signed in on this machine. The token is stored locally and can be revoked from GitHub at any time.
              </div>
              <div className="set-row">
                <button className="btn btn-sm" disabled={busy} onClick={() => void signOut()}>
                  Sign out
                </button>
              </div>
            </div>
          ) : !configured ? (
            <div className="set-block">
              <span className="kicker">Connect GitHub</span>
              <div className="set-note">
                Sign-in uses the OAuth device flow, so ptype needs a GitHub OAuth App of its own. Create one, enable{" "}
                <b>Device Flow</b> in its settings, then paste its client id here. No client secret is needed.
              </div>
              <div className="set-row">
                <span className="mono faint" style={{ fontSize: 12, flex: 1, minWidth: 220 }}>{NEW_APP_URL}</span>
                <button className="btn btn-sm" onClick={() => copy(NEW_APP_URL, "url")}>
                  {copied === "url" ? "copied" : "Copy"}
                </button>
              </div>
              <div className="set-row">
                <input
                  className="input mono"
                  style={{ flex: 1, minWidth: 220, fontSize: 12.5 }}
                  placeholder="Iv1.xxxxxxxxxxxxxxxx"
                  value={clientInput}
                  onChange={(e) => setClientInput(e.target.value)}
                  aria-label="github client id"
                />
                <button className="btn btn-primary btn-sm" disabled={busy || !clientInput.trim()} onClick={() => void saveClient()}>
                  Save
                </button>
              </div>
            </div>
          ) : device ? (
            <div className="set-block">
              <span className="kicker">Enter this code on GitHub</span>
              <div className="set-row">
                <span className="acct-code">{device.user_code}</span>
                <button className="btn btn-sm" onClick={() => copy(device.user_code, "code")}>
                  {copied === "code" ? "copied" : "Copy"}
                </button>
              </div>
              <div className="set-note">
                {status === "slow_down" ? "Slowing down to respect GitHub's rate limit…" : "Waiting for you to authorize in the browser…"}
              </div>
              <div className="set-row">
                <button className="btn btn-sm" onClick={() => void api.authOpen().catch(() => {})}>
                  Open github.com/login/device
                </button>
                <button className="btn btn-sm" disabled={busy} onClick={() => void start()}>
                  Restart
                </button>
              </div>
            </div>
          ) : (
            <div className="set-block">
              <span className="kicker">Sign in</span>
              <div className="set-row">
                <button className="btn btn-primary" disabled={busy} onClick={() => void start()}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                  </svg>
                  Continue with GitHub
                </button>
              </div>
            </div>
          )}

          {error ? (
            <div className="faint" style={{ color: "var(--ember)", fontSize: 12.5 }}>
              {error}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
