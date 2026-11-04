"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PixelIcon } from "@/components/PixelIcon";
import { FaIcon } from "@/components/FaIcon";
import ApplyModal from "@/components/ApplyModal";
import { ROLE_COUNT, TEAMS } from "@/lib/jobs";
import styles from "./search.module.css";

export default function Search() {
  const [query, setQuery] = useState("");
  const [teams, setTeams] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!filterRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();

  const results = useMemo(
    () =>
      TEAMS.map((team) => ({
        ...team,
        roles: team.roles.filter((role) => {
          if (teams.length > 0 && !teams.includes(team.id)) return false;
          if (!q) return true;
          const text = `${team.name} ${role.title} ${role.body} ${role.meta}`.toLowerCase();
          return text.includes(q);
        }),
      })).filter((team) => team.roles.length > 0),
    [q, teams],
  );

  const count = results.reduce((n, team) => n + team.roles.length, 0);
  const filtered = teams.length > 0 || q.length > 0;

  const toggle = (id: string) =>
    setTeams((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const clear = () => {
    setTeams([]);
    setQuery("");
  };

  return (
    <>
      <form
        className={styles.bar}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      >
        <div className={styles.filterWrap} ref={filterRef}>
          <button
            type="button"
            className={`${styles.filterBtn}${teams.length > 0 ? ` ${styles.filterOn}` : ""}`}
            onClick={() => setOpen((v) => !v)}
            aria-label="Filter by team"
            aria-expanded={open}
            aria-controls="team-filter"
          >
            <FaIcon name="filter" size={20} />
          </button>

          {open ? (
            <div className={styles.pop} id="team-filter" role="dialog" aria-label="Filter by team">
              <p className={styles.popHead}>Teams</p>
              {TEAMS.map((team) => {
                const on = teams.includes(team.id);
                return (
                  <button
                    key={team.id}
                    type="button"
                    className={styles.option}
                    onClick={() => toggle(team.id)}
                    aria-pressed={on}
                  >
                    <span className={`${styles.box}${on ? ` ${styles.boxOn}` : ""}`} />
                    {team.name}
                    <span className={styles.optionCount}>{team.roles.length}</span>
                  </button>
                );
              })}
              <button type="button" className={styles.clear} onClick={() => setTeams([])}>
                All teams
              </button>
            </div>
          ) : null}
        </div>

        <input
          className={styles.input}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search roles, teams or skills"
          aria-label="Search jobs"
        />

        <button type="submit" className={styles.go}>
          Go
        </button>
      </form>

      <div className={styles.results} ref={resultsRef}>
        <p className={styles.count}>
          {filtered ? `${count} of ${ROLE_COUNT} roles` : `${ROLE_COUNT} open roles`}
        </p>

        {results.map((team) => (
          <section className={styles.group} key={team.id}>
            <div className={styles.groupHead}>
              <PixelIcon kind={team.id} size={28} className={styles.groupIcon} />
              <h2 className={styles.groupTitle}>{team.name}</h2>
              <span className={styles.groupCount}>{team.roles.length}</span>
            </div>

            <ul className={styles.roles}>
              {team.roles.map((role) => (
                <li key={role.title}>
                  <div>
                    <h3 className={styles.roleTitle}>{role.title}</h3>
                    <p className={styles.roleBody}>{role.body}</p>
                  </div>
                  <div className={styles.side}>
                    <p className={styles.meta}>{role.meta}</p>
                    <ApplyModal
                      role={role.title}
                      team={team.name}
                      teamId={team.id}
                      className={styles.apply}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {count === 0 ? (
          <div className={styles.empty}>
            <p>No roles match that. Try another word, or look at every team.</p>
            <button type="button" className={styles.clearAll} onClick={clear}>
              Clear the search
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
