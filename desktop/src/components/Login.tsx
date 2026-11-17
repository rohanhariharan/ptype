import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { Account, AuthProvider, DeviceStart } from "../lib/types";

/**
 * The first screen. Signing in exists for one reason: a Porch needs a stable
 * identity, so a handle is minted here and a UUID is attached to the account.
 * Nothing about the projects leaves the machine, and every way out of this
 * screen is honest about what it does — including the one that signs you out
 * of the idea entirely.
 */

/** The browser has focus when the callback lands; give it back. */
function focusWindow() {
  void import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => getCurrentWindow().setFocus())
    .catch(() => {});
}

const EMAIL_UNAVAILABLE =
  "Magic links need a mail relay, which this build doesn't have. Use GitHub or Google.";

function GoogleMark() {
  return (
    <svg className="login-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.87c2.27-2.09 3.55-5.17 3.55-8.89Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.87-3.02c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.27a7.2 7.2 0 0 1 0-4.54V6.64H1.29a11.99 11.99 0 0 0 0 10.72l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.7 0 3.99 2.47 1.29 6.64l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg className="login-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16.36 12.72c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.09-2.01-3.76-2.04-1.6-.16-3.12.94-3.93.94-.81 0-2.06-.92-3.39-.89-1.74.03-3.35 1.01-4.25 2.57-1.81 3.14-.46 7.8 1.3 10.35.86 1.25 1.89 2.65 3.24 2.6 1.3-.05 1.79-.84 3.36-.84 1.57 0 2.01.84 3.39.81 1.4-.02 2.29-1.27 3.15-2.52.99-1.44 1.4-2.84 1.42-2.91-.03-.01-2.72-1.04-2.75-4.16ZM13.84 5.05c.72-.87 1.2-2.08 1.07-3.29-1.03.04-2.28.69-3.02 1.56-.66.77-1.24 2-1.09 3.18 1.15.09 2.32-.58 3.04-1.45Z"
      />
    </svg>
  );
}

function GithubMark() {
  return (
    <svg className="login-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 2.5a9.5 9.5 0 0 0-3 18.52c.47.09.65-.2.65-.46v-1.77c-2.64.57-3.2-1.36-3.2-1.36-.43-1.1-1.06-1.4-1.06-1.4-.87-.59.06-.58.06-.58.96.07 1.46 1 1.46 1 .85 1.46 2.24 1.04 2.79.79.09-.62.33-1.04.6-1.28-2.11-.24-4.33-1.06-4.33-4.7 0-1.04.37-1.89.98-2.55-.1-.24-.42-1.2.09-2.5 0 0 .8-.26 2.61.97a9 9 0 0 1 4.75 0c1.81-1.23 2.61-.97 2.61-.97.51 1.3.19 2.26.1 2.5.61.66.97 1.51.97 2.55 0 3.65-2.23 4.46-4.35 4.69.34.3.65.88.65 1.78v2.63c0 .26.18.56.66.46A9.5 9.5 0 0 0 12 2.5Z"
      />
    </svg>
  );
}

export default function Login({ onDone }: { onDone: (account: Account | null) => void }) {
  const [providers, setProviders] = useState<AuthProvider[] | null>(null);
  const [step, setStep] = useState<"signin" | "handle">("signin");
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [device, setDevice] = useState<DeviceStart | null>(null);
  const [deviceDone, setDeviceDone] = useState(false);
  const [handle, setHandle] = useState("");
  const [handleError, setHandleError] = useState<string | null>(null);
  const [skipNote, setSkipNote] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    void api
      .auth()
      .then((res) => {
        if (!alive.current) return;
        setProviders(res.providers);
        if (res.account) arrive(res.account);
      })
      .catch(() => setProviders([]));
    return () => {
      alive.current = false;
    };
    // arrive is stable for this purpose — it only touches setState.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Signed in. Ask for a handle only if this account has never claimed one. */
  function arrive(next: Account) {
    setAccount(next);
    setDevice(null);
    setBusy(null);
    if (next.handle) {
      onDone(next);
      return;
    }
    const suggestion = (next.login || next.email?.split("@")[0] || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    setHandle(suggestion);
    setStep("handle");
  }

  /**
   * Wait for the browser half of the loopback flow. The engine records what the
   * callback did, so this reports the real outcome instead of waiting out a
   * timeout and guessing.
   */
  async function waitForGoogle(until: number) {
    if (!alive.current) return;
    if (Date.now() > until) {
      setBusy(null);
      setNote("No answer from the browser. Try again.");
      return;
    }
    try {
      const res = await api.googleResult();
      if (!alive.current) return;
      if (res.status === "ok" && res.account) {
        setBusy(null);
        focusWindow();
        arrive(res.account);
        return;
      }
      if (res.status === "error") {
        setBusy(null);
        setNote(res.error || "Google sign-in failed.");
        return;
      }
    } catch {
      /* engine restarting — keep waiting */
    }
    setTimeout(() => void waitForGoogle(until), 900);
  }

  async function github() {
    setNote(null);
    setBusy("github");
    try {
      const started = await api.authStart();
      if (!alive.current) return;
      setDevice(started);
      void api.authOpen().catch(() => {});
      void pollDevice(started.interval || 5, Date.now() + started.expires_in * 1000);
    } catch (err) {
      setBusy(null);
      setNote((err as Error).message || "GitHub sign-in failed to start.");
    }
  }

  async function pollDevice(interval: number, until: number) {
    if (!alive.current) return;
    if (Date.now() > until) {
      setBusy(null);
      setDevice(null);
      setNote("That code expired. Start again.");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.max(interval, 5) * 1000));
    if (!alive.current) return;
    try {
      const result = await api.authPoll();
      if (!alive.current) return;
      if (result.status === "complete" && result.account) {
        setDeviceDone(true);
        arrive(result.account);
        return;
      }
      if (result.status === "expired" || result.status === "denied" || result.status === "error") {
        setBusy(null);
        setDevice(null);
        setDeviceDone(false);
        setNote(
          result.status === "denied"
            ? "You cancelled in the browser."
            : result.status === "expired"
              ? "That code expired. Start again."
              : result.error || "GitHub sign-in failed.",
        );
        return;
      }
      void pollDevice(result.interval ?? interval, until);
    } catch {
      void pollDevice(interval, until);
    }
  }

  async function google() {
    setNote(null);
    setBusy("google");
    try {
      const started = await api.googleStart();
      if (!alive.current) return;
      if (started.error || !started.url) {
        setBusy(null);
        setNote(started.error || "Google sign-in failed to start.");
        return;
      }
      void waitForGoogle(Date.now() + 180_000);
    } catch (err) {
      setBusy(null);
      setNote((err as Error).message || "Google sign-in failed to start.");
    }
  }

  async function claim(event: FormEvent) {
    event.preventDefault();
    const clean = handle.trim().toLowerCase();
    if (!clean) {
      setHandleError("Pick a handle.");
      return;
    }
    setHandleError(null);
    setBusy("handle");
    try {
      const res = await api.setHandle(clean);
      if (!alive.current) return;
      setBusy(null);
      if (res?.account) onDone(res.account);
      else onDone({ ...(account as Account), handle: clean });
    } catch (err) {
      if (!alive.current) return;
      setBusy(null);
      setHandleError((err as Error).message || "Could not save that handle.");
    }
  }

  const ready = (id: string) => !!providers?.find((p) => p.id === id)?.configured;

  return (
    <div className="login">
      <div className="login-shell">
        <div className="login-dots" aria-hidden="true">
          <i className={step === "signin" ? "on" : ""} />
          <i className={step === "handle" ? "on" : ""} />
        </div>

        {step === "signin" ? (
          <section className="login-page" key="signin">
            <h1 className="login-title">Welcome to Typecode</h1>
            <p className="login-lede">
              Your machine, your model, your work. Sign in so people can find you on a Porch.
            </p>

            <form
              className="login-form"
              onSubmit={(event) => {
                event.preventDefault();
                setNote(EMAIL_UNAVAILABLE);
              }}
            >
              <label className="login-label" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
                className="login-input"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                disabled={!!busy}
              />
              <button className="login-btn primary" type="submit" disabled={!!busy}>
                Sign in
              </button>
            </form>

            <div className="login-or">or</div>

            <div className="login-providers">
              <button
                className="login-btn provider"
                type="button"
                onClick={() => void github()}
                disabled={!!busy || !ready("github")}
              >
                <GithubMark />
                {busy === "github" && !device ? "Waiting for GitHub…" : "Continue with GitHub"}
              </button>
              <button
                className="login-btn provider"
                type="button"
                onClick={() => void google()}
                disabled={!!busy || !ready("google")}
              >
                <GoogleMark />
                {busy === "google" ? "Waiting for Google…" : "Continue with Google"}
              </button>
              <button
                className="login-btn provider"
                type="button"
                onClick={() => setNote("Apple sign-in needs a paid Apple Developer account for the entitlement. It is not available yet.")}
                disabled={!!busy}
              >
                <AppleMark />
                Continue with Apple
              </button>
            </div>

            {busy === "google" ? (
              <p className="login-note" role="status">
                Finish in the browser. This screen continues on its own, and Typecode comes back to
                the front when you are done.
              </p>
            ) : null}

            {device && step === "signin" ? (
              <div className="login-device">
                <p className="login-device-code">{device.user_code}</p>
                <p className="login-device-hint">
                  {deviceDone ? "Approved." : "Enter that code at github.com/login/device. This screen updates on its own."}
                </p>
                <button className="login-link" type="button" onClick={() => void api.authOpen().catch(() => {})}>
                  Open the page again
                </button>
              </div>
            ) : null}

            {note ? (
              <p className="login-note" role="status">
                {note}
              </p>
            ) : null}

            <p className="login-small">
              Typecode works offline. Signing in gives you a handle on a Porch — it is not a
              subscription, and nothing in your projects is uploaded.
            </p>

            <button className="login-skip" type="button" onClick={() => setSkipNote((v) => !v)} disabled={!!busy}>
              Continue without signing in
            </button>
            {skipNote ? (
              <div className="login-skip-note">
                <p>No handle, no Porch. You can sign in later from Settings.</p>
                <button className="login-skip" type="button" onClick={() => onDone(null)}>
                  Continue to the app
                </button>
              </div>
            ) : null}
          </section>
        ) : (
          <section className="login-page" key="handle">
            <h1 className="login-title">Set up your handle</h1>
            <p className="login-lede">
              A short name people see when they are on your Porch. You can change it later.
            </p>

            <form className="login-form" onSubmit={(event) => void claim(event)}>
              <label className="login-label" htmlFor="login-handle">
                Handle
              </label>
              <div className="login-handle">
                <span aria-hidden="true">@</span>
                <input
                  id="login-handle"
                  type="text"
                  value={handle}
                  onChange={(event) => setHandle(event.target.value.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase())}
                  placeholder="rohan"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={24}
                  disabled={!!busy}
                />
              </div>
              <button className="login-btn primary" type="submit" disabled={!!busy}>
                {busy === "handle" ? "Saving…" : "Continue"}
              </button>
            </form>

            <p className="login-hint">
              {handle ? (
                <>
                  <b>@{handle}</b> is yours on this machine.
                </>
              ) : (
                "Lowercase letters, numbers and dashes."
              )}
            </p>

            {handleError ? (
              <p className="login-note" role="status">
                {handleError}
              </p>
            ) : null}

            <button className="login-back" type="button" onClick={() => setStep("signin")} disabled={!!busy}>
              Back
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
