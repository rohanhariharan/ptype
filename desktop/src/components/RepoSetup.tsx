import { useEffect, useRef, useState } from "react";
import { Cancel01Icon, Hammer01Icon, Settings01Icon } from "@hugeicons/core-free-icons";
import { SiGithub } from "@icons-pack/react-simple-icons";
import { api } from "../lib/api";
import type { RepoSetupEvent } from "../lib/types";
import Icon from "./Icon";

/** GitHub brand mark (Simple Icons). */
function GithubIcon() {
  return <SiGithub size={16} color="currentColor" />;
}

function WrenchIcon() {
  return <Icon icon={Hammer01Icon} size={18} />;
}

function GearIcon() {
  return <Icon icon={Settings01Icon} size={18} />;
}

function quote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function slug(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "project"
  );
}

export default function RepoSetup({
  path,
  name,
  onClose,
  onCreated,
}: {
  path: string;
  name: string;
  onClose: () => void;
  onCreated: (project: { id: string; title: string }) => void;
}) {
  const [tab, setTab] = useState<"manual" | "auto">("manual");
  const [running, setRunning] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("Ready when you are.");
  const [detail, setDetail] = useState("");
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      controller.current?.abort();
    };
  }, []);

  const repoName = slug(name);
  const commands = [
    { label: "Go to the folder", cmd: `cd ${quote(path)}` },
    { label: "Start a repository", cmd: "git init" },
    { label: "Stage everything", cmd: "git add -A" },
    { label: "Write the first commit", cmd: 'git commit -m "Initial commit"' },
    {
      label: "Create it on GitHub",
      cmd: `gh repo create ${repoName} --private --source=. --remote=origin --push`,
    },
  ];

  async function copy(index: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied(null), 1300);
    } catch {
      setCopied(null);
    }
  }

  async function run() {
    if (running) return;
    setTab("auto");
    setRunning(true);
    setShowProgress(true);
    setDone(false);
    setFailed(false);
    setProgress(0);
    setStatus("Starting…");
    setDetail("");
    const ac = new AbortController();
    controller.current = ac;
    let project: { id: string; title: string } | undefined;
    try {
      await api.setupRepo(
        path,
        { name: repoName, visibility: "private", github: true },
        (event: RepoSetupEvent) => {
          setProgress(Math.max(0, Math.min(100, event.progress)));
          setStatus(event.label);
          setDetail(event.detail ?? "");
          if (event.project) {
            project = event.project;
            setRunning(false);
            setDone(true);
            setStatus(`${event.label} — opening chat…`);
            setTimeout(() => {
              if (!closed.current) onCreated(event.project!);
            }, 1100);
          }
        },
        ac.signal,
      );
      if (!project) {
        setRunning(false);
        setFailed(true);
        setStatus("Setup stopped before the project opened.");
      }
    } catch (err) {
      if (ac.signal.aborted) return;
      setRunning(false);
      setFailed(true);
      setStatus("Setup failed.");
      setDetail(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel repo-setup" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>Set up {name}</h2>
          </div>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close repo setup">
            <Icon icon={Cancel01Icon} size={16} />
          </button>
        </div>

        <div className="repo-path mono" title={path}>
          {path}
        </div>

        <div className="repo-modes" role="tablist" aria-label="Repository setup mode">
          <button
            className={`repo-mode${tab === "manual" ? " on" : ""}`}
            role="tab"
            aria-selected={tab === "manual"}
            onClick={() => setTab("manual")}
            disabled={running || done}
          >
            <WrenchIcon />
            <span>Manual Setup</span>
          </button>
          <button
            className={`repo-mode${tab === "auto" ? " on" : ""}`}
            role="tab"
            aria-selected={tab === "auto"}
            onClick={() => setTab("auto")}
            disabled={running || done}
          >
            <GearIcon />
            <span>Auto Setup</span>
          </button>
        </div>

        {showProgress ? (
          <div className="repo-progress-stage">
            <div className={`repo-progress${done ? " done" : ""}`} aria-label="Repository setup progress">
              <span style={{ width: `${progress}%` }} />
            </div>
            <div className="repo-progress-pct">{progress}%</div>
            <div className="repo-status">
              <span className={`repo-dot ${done ? "done" : running ? "live" : failed ? "error" : ""}`} />
              <span>{status}</span>
            </div>
            {detail ? <pre className="repo-detail">{detail}</pre> : null}
            {failed ? (
              <button className="btn btn-sm" onClick={() => void run()}>
                Try again
              </button>
            ) : null}
          </div>
        ) : tab === "manual" ? (
          <div className="repo-manual">
            <p className="faint" style={{ margin: 0 }}>
              Run these in zsh from the folder. The last one needs the GitHub CLI and <code>gh auth login</code>.
            </p>
            {commands.map((step, index) => (
              <div className="repo-command" key={step.label}>
                <div className="repo-command-head">
                  <span>{step.label}</span>
                  <button className="btn btn-sm" onClick={() => void copy(index, step.cmd)}>
                    {copied === index ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="repo-code">
                  <code>{step.cmd}</code>
                </pre>
              </div>
            ))}
            <p className="repo-hint">
              If git has no identity yet, set it once: <code>git config user.name "Your Name"</code> and{" "}
              <code>git config user.email "you@example.com"</code>.
            </p>
          </div>
        ) : (
          <div className="repo-auto">
            <button className="btn btn-primary repo-auto-btn" onClick={() => void run()}>
              <GithubIcon />
              <span>Set Up a Repo</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
