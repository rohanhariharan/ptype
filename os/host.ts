import type { AgentAction, Project, Seed, Thread } from './types';

/**
 * The device talks to the world only through a Host. On hardware this is the
 * HTTPS client + audio + LED + haptic drivers; in the emulator it is a fake.
 * The OS never touches fetch, timers, or the DOM directly.
 */
export interface Host {
  /** Cached projects from GET /device/:key/projects. */
  projects(): Project[];
  /** Push a new seed into a running project (POST /device/:key/query). */
  fileSeed(seed: Seed): void;
  /** Tool calls Pip has taken across a project. */
  actions(projectId: string): AgentAction[];
  /** The thread hanging off a task. */
  thread(todoId: string): Thread | undefined;
  /** Wall-clock time (ms). */
  now(): number;
  /** Bring up the saved Wi-Fi network; resolves to connected or not. */
  connect(): boolean;
  /** Transcribe the just-captured audio. Synchronous in v1. */
  transcribe(): string;
  /** Speak a short reply through the amp + speaker. */
  say(text: string): void;
  /** Drive the LED ring. */
  led(color: string): void;
  /** Fire the haptic heartbeat. */
  buzz(): void;
}
