import { useEffect, useState } from 'react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { api } from '../lib/api';
import Icon from '../components/Icon';
import type { Skill } from '../lib/types';

interface Draft {
  name: string;
  description: string;
  triggers: string;
  body: string;
}

const EMPTY: Draft = { name: '', description: '', triggers: '', body: '' };

function toDraft(skill: Skill): Draft {
  return {
    name: skill.name,
    description: skill.description,
    triggers: skill.triggers.join(', '),
    body: skill.body,
  };
}

export default function Skills() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [detail, setDetail] = useState<Skill | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void api
      .skills()
      .then(({ skills: list }) => setSkills(list))
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  function open(skill: Skill) {
    setDetail(skill);
    setEditing(false);
    setDraftId(null);
    setErr(null);
  }

  function startNew() {
    setDetail(null);
    setDraftId(null);
    setEditing(true);
    setDraft(EMPTY);
    setErr(null);
  }

  function edit(skill: Skill) {
    setDetail(null);
    setDraftId(skill.id);
    setEditing(true);
    setDraft(toDraft(skill));
    setErr(null);
  }

  function duplicate(skill: Skill) {
    setDetail(null);
    setDraftId(null);
    setEditing(true);
    setDraft({ ...toDraft(skill), name: `${skill.name} (custom)` });
    setErr(null);
  }

  function cancel() {
    if (draftId) {
      const existing = skills.find((skill) => skill.id === draftId);
      if (existing) {
        setDetail(existing);
        setEditing(false);
        return;
      }
    }
    setEditing(false);
    setDetail(null);
    setDraftId(null);
  }

  async function save() {
    if (!draft.name.trim() || !draft.body.trim()) {
      setErr('A name and instructions are required.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const result = await api.saveSkill(
        {
          name: draft.name.trim(),
          description: draft.description.trim(),
          triggers: draft.triggers,
          body: draft.body,
        },
        draftId ?? undefined,
      );
      setSkills(result.skills);
      setDraftId(result.skill.id);
      setEditing(false);
      setDetail(result.skill);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!draftId || !window.confirm(`Delete “${draft.name}”?`)) return;
    setBusy(true);
    setErr(null);
    try {
      const result = await api.deleteSkill(draftId);
      setSkills(result.skills);
      setDetail(null);
      setDraftId(null);
      setEditing(false);
      setDraft(EMPTY);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-inner stack">
      <div className="toolbar">
        <h1 className="page-title">Skills</h1>
        <span className="faint" style={{ fontSize: 12 }}>{skills.length} available</span>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="btn btn-primary btn-sm" onClick={startNew}>New skill</button>
      </div>

      <p className="faint" style={{ fontSize: 12.5, lineHeight: 1.55, maxWidth: 720 }}>
        Reusable instructions Pip loads for a task.
      </p>

      {err && !editing ? <div className="panel pad" style={{ color: 'var(--ember)' }}>{err}</div> : null}

      <div className="skills-grid">
        {skills.map((skill) => (
          <button className="skill-card" key={skill.id} onClick={() => open(skill)}>
            <span className="skill-card-kind">{skill.builtin ? 'Built-in' : 'Custom'}</span>
            <h3>{skill.name}</h3>
            <p>{skill.description || 'No description'}</p>
            <span className="skill-card-triggers">
              {skill.triggers.length ? skill.triggers.slice(0, 3).join(', ') : 'No triggers'}
            </span>
          </button>
        ))}
        <button className="skill-card skill-card-new" onClick={startNew}>
          <span className="skill-card-plus" aria-hidden="true">+</span>
          <span>New skill</span>
        </button>
      </div>

      <p className="faint" style={{ fontSize: 11.5 }}>
        Custom skills live in <span className="mono">~/.config/ptype/skills/</span> as markdown files.
      </p>

      {detail ? (
        <div className="modal-backdrop" onMouseDown={() => setDetail(null)}>
          <div className="modal panel skill-detail" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="stack" style={{ gap: 2, minWidth: 0 }}>
                <h2>{detail.name}</h2>
                <span className="faint" style={{ fontSize: 12.5 }}>{detail.description}</span>
              </div>
              <span className="spacer" style={{ flex: 1 }} />
              {detail.builtin ? (
                <button className="btn btn-sm" onClick={() => duplicate(detail)}>Duplicate</button>
              ) : (
                <button className="btn btn-sm" onClick={() => edit(detail)}>Edit</button>
              )}
              <button className="btn-icon" onClick={() => setDetail(null)} aria-label="Close skill">
                <Icon icon={Cancel01Icon} size={16} />
              </button>
            </div>
            {detail.triggers.length ? (
              <div className="skill-detail-triggers">
                {detail.triggers.slice(0, 10).map((trigger) => (
                  <span className="skill-trigger" key={trigger}>{trigger}</span>
                ))}
              </div>
            ) : null}
            <pre className="skill-body">{detail.body}</pre>
          </div>
        </div>
      ) : null}

      {editing ? (
        <div className="modal-backdrop" onMouseDown={cancel}>
          <div className="modal panel skill-modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{draftId ? 'Edit skill' : 'New skill'}</h2>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn-icon" onClick={cancel} aria-label="Close skill editor">
                <Icon icon={Cancel01Icon} size={16} />
              </button>
            </div>
            <div className="skill-form">
              {err ? <div className="faint" style={{ color: 'var(--ember)' }}>{err}</div> : null}

              <label className="skill-label" htmlFor="skill-name">Name</label>
              <input id="skill-name" className="input" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Frontend review" />

              <label className="skill-label" htmlFor="skill-description">Description</label>
              <input id="skill-description" className="input" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} placeholder="What this skill is for" />

              <label className="skill-label" htmlFor="skill-triggers">Triggers</label>
              <input id="skill-triggers" className="input" value={draft.triggers} onChange={(e) => setDraft((d) => ({ ...d, triggers: e.target.value }))} placeholder="frontend, css, react, landing page" />
              <span className="faint" style={{ fontSize: 11 }}>Comma-separated words. Pip auto-loads a skill when one appears in the task.</span>

              <label className="skill-label" htmlFor="skill-body">Instructions</label>
              <textarea
                id="skill-body"
                className="input skill-textarea"
                rows={14}
                value={draft.body}
                onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                placeholder="Markdown instructions Pip should follow…"
              />

              <div className="skill-form-actions">
                {draftId ? <button className="btn btn-sm" onClick={() => void remove()} disabled={busy}>Delete</button> : null}
                <span className="spacer" style={{ flex: 1 }} />
                <button className="btn btn-sm" onClick={cancel} disabled={busy}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={busy}>
                  {busy ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
