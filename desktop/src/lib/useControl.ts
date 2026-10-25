import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { ControlState, Job, MeshResp } from "./types";

/** Live view of the engine's control plane: active task runs, detached jobs,
 *  mesh workers and the pause switch. Kept outside the snapshot poll so the
 *  control surface can stay fast while a run is moving. */
export function useControl(online: boolean, pollMs = 1400) {
  const [control, setControl] = useState<ControlState | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [mesh, setMesh] = useState<MeshResp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (!online || busy.current) return;
    busy.current = true;
    try {
      const [nextControl, nextJobs, nextMesh] = await Promise.all([api.control(), api.jobs(), api.mesh()]);
      setControl(nextControl);
      setJobs(nextJobs.jobs);
      setMesh(nextMesh);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  }, [online]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), pollMs);
    return () => window.clearInterval(t);
  }, [refresh, pollMs]);

  const pause = useCallback(async () => {
    await api.pauseAll();
    await refresh();
  }, [refresh]);

  const resume = useCallback(async () => {
    await api.resumeAll();
    await refresh();
  }, [refresh]);

  const stopAll = useCallback(async () => {
    await api.stopAll();
    await refresh();
  }, [refresh]);

  const stopRun = useCallback(
    async (id: string) => {
      await api.stopRun(id);
      await refresh();
    },
    [refresh],
  );

  const stopJob = useCallback(
    async (id: string) => {
      await api.stopJob(id);
      await refresh();
    },
    [refresh],
  );

  return { control, jobs, mesh, error, refresh, pause, resume, stopAll, stopRun, stopJob };
}
