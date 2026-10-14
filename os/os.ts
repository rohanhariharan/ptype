import { SCREEN, type Frame, type Op, type Region } from './draw';
import {
  EMBER,
  EYE_IDS,
  EYE_NAMES,
  HAIRLINE,
  INK,
  MUTED,
  PALETTE_IDS,
  PALETTE_NAMES,
  PAPER,
  PIP_PALETTES,
  RAINBOW,
} from './palette';
import {
  progressOf,
  type EyeStyle,
  type MarkState,
  type OsState,
  type PaletteId,
  type PipAppearance,
  type Project,
  type Seed,
  type Thread,
  type Todo,
} from './types';
import { contextRemaining, projectContextRemaining } from './threads';
import type { Host } from './host';

const CX = SCREEN / 2;

const BOOT_MS = 1600;
const WIFI_MS = 1400;
const CAPTURE_MS = 1400;
const WORKING_MS = 2200;
/** A second press inside this window counts as a double-press, not a capture. */
const DOUBLE_MS = 420;

const CONTENT_TOP = 64;
const FOOTER_TOP = 424;

type CustomizeTab = 'colors' | 'eyes';

export class DeviceOS {
  state: OsState = 'boot';
  mark: MarkState = 'idle';
  focused = 0;
  seedCount = 0;
  lastSeed: Seed | null = null;
  transcript = '';
  appearance: PipAppearance = { name: 'Pip', palette: 'rainbow', eyes: 'pill' };
  customizeTab: CustomizeTab = 'colors';
  prompt = '';
  answer = '';
  streaming = false;
  activeThread: Thread | null = null;
  threadStream = '';
  hoverId: string | null = null;
  tooltip = '';

  private tInState = 0;
  private t = 0;
  private nowMs = 0;
  private buzzFlag = false;
  private seedSeq = 0;
  private tapArmed = false;
  private lastTapAt = 0;
  private scroll = 0;
  private maxScroll = 0;

  constructor(private host: Host) {}

  private go(next: OsState) {
    this.state = next;
    this.tInState = 0;
    this.scroll = 0;
  }

  private toHome() {
    this.tapArmed = false;
    this.mark = 'idle';
    this.host.led(INK);
    this.go('homescreen');
  }

  scrollBy(dy: number) {
    this.scroll = Math.max(0, Math.min(this.maxScroll, this.scroll + dy));
  }

  get scrollY(): number {
    return this.scroll;
  }

  /** Report which interactive region the pointer is over (for tooltips). */
  hover(id: string | null) {
    this.hoverId = id;
  }

  press() {
    if (this.tapArmed && this.nowMs - this.lastTapAt <= DOUBLE_MS) {
      this.toHome();
      return;
    }
    const interactive: OsState[] = ['homescreen', 'project', 'thread', 'offline', 'customize'];
    if (interactive.includes(this.state)) {
      this.mark = 'listening';
      this.host.led(RAINBOW[3]);
      this.go('listening');
    }
  }

  release() {
    if (this.state !== 'listening') return;
    this.lastTapAt = this.nowMs;
    this.tapArmed = true;
  }

  action(id: string) {
    if (id.startsWith('proj:')) {
      const i = Number(id.slice(5));
      const n = this.host.projects().length;
      if (Number.isInteger(i) && i >= 0 && i < n) {
        this.focused = i;
        this.go('project');
      }
      return;
    }
    if (id.startsWith('task:')) {
      const todoId = id.slice(5);
      const thread = this.host.thread(todoId);
      if (thread) {
        this.activeThread = thread;
        this.threadStream = '';
        this.go('thread');
      }
      return;
    }
    if (id.startsWith('swatch:')) {
      const p = id.slice(7) as PaletteId;
      if (PIP_PALETTES[p]) this.appearance.palette = p;
      return;
    }
    if (id.startsWith('eyes:')) {
      const e = id.slice(5) as EyeStyle;
      if (EYE_IDS.includes(e)) this.appearance.eyes = e;
      return;
    }
    if (id === 'tab:colors') this.customizeTab = 'colors';
    else if (id === 'tab:eyes') this.customizeTab = 'eyes';
    else if (id === 'customize') this.go('customize');
    else if (id === 'back') this.state === 'thread' ? this.go('project') : this.toHome();
    else if (id === 'retry') this.go('wifi');
  }

  setName(name: string) {
    const trimmed = name.trim().slice(0, 16);
    this.appearance.name = trimmed || 'Pip';
  }

  /** Begin a streamed agent answer to a text prompt. */
  ask(prompt: string) {
    this.prompt = prompt.trim();
    this.answer = '';
    this.streaming = true;
    this.mark = 'working';
    this.host.led(RAINBOW[4]);
    this.go('agent');
  }

  token(text: string) {
    if (this.state !== 'agent') return;
    this.answer += text;
  }

  done() {
    this.streaming = false;
    this.mark = 'idle';
    this.host.led(INK);
  }

  /** Continue the open thread as a streamed agent message. */
  threadBegin() {
    this.threadStream = '';
    this.mark = 'working';
    this.host.led(RAINBOW[4]);
  }

  /** Swap in a thread fetched from the server (e.g. after the agent runs). */
  setThread(thread: Thread) {
    this.activeThread = thread;
  }

  threadToken(text: string) {
    this.threadStream += text;
  }

  threadDone() {
    if (this.activeThread && this.threadStream.trim()) {
      this.activeThread.messages.push({
        id: `${this.activeThread.todo_id}-m${this.activeThread.messages.length + 1}`,
        role: 'agent',
        text: this.threadStream.trim(),
        ts: this.host.now(),
      });
    }
    this.threadStream = '';
    this.mark = 'idle';
    this.host.led(INK);
  }

  tick(dtMs: number) {
    this.t += dtMs / 1000;
    this.nowMs += dtMs;
    this.tInState += dtMs;
    this.buzzFlag = false;

    if (this.tapArmed && this.nowMs - this.lastTapAt > DOUBLE_MS) this.capture();

    switch (this.state) {
      case 'boot':
        if (this.tInState >= BOOT_MS) this.go('wifi');
        break;
      case 'wifi':
        if (this.tInState >= WIFI_MS) {
          this.mark = 'idle';
          this.go(this.host.connect() ? 'homescreen' : 'offline');
        }
        break;
      case 'capture':
        if (this.tInState >= CAPTURE_MS) this.fileSeed();
        break;
      case 'working':
        if (this.tInState >= WORKING_MS) this.toHome();
        break;
    }
  }

  private capture() {
    this.tapArmed = false;
    if (this.state !== 'listening') return;
    this.transcript = this.host.transcribe();
    this.mark = 'brainstorming';
    this.host.led(RAINBOW[4]);
    this.go('capture');
  }

  private fileSeed() {
    const projects = this.host.projects();
    const project: Project | undefined = projects[this.focused % Math.max(1, projects.length)];
    const seed: Seed = {
      id: `seed-${++this.seedSeq}`,
      kind: 'voice',
      content: this.transcript,
      created_at: Date.now(),
      project_id: project?.id,
      tags: ['capture'],
    };
    this.host.fileSeed(seed);
    this.host.say(`${this.appearance.name} filed that to ${project?.title ?? 'your project'}`);
    this.lastSeed = seed;
    this.seedCount++;
    this.mark = 'working';
    this.host.led(EMBER);
    this.host.buzz();
    this.buzzFlag = true;
    this.go('working');
  }

  private focusedProject(): Project | undefined {
    const projects = this.host.projects();
    return projects[this.focused % Math.max(1, projects.length)];
  }

  private markProgress(): number {
    const p = this.focusedProject();
    return p ? progressOf(p).fraction : 0.68;
  }

  render(): Frame {
    const ops: Op[] = [];
    const regions: Region[] = [];
    const progress = this.markProgress();
    const enter = this.tInState / 1000;
    let led = INK;
    let haptics = this.buzzFlag;

    ops.push({ op: 'clear', color: PAPER });
    this.tooltip = '';

    switch (this.state) {
      case 'boot':
      case 'wifi': {
        this.statusBar(ops, this.state === 'wifi' ? 'connecting' : 'starting');
        ops.push({ op: 'mark', cx: CX, cy: 208, r: 104, state: 'idle', progress: 0.68, enter });
        ops.push({ op: 'text', x: CX, y: 372, text: 'ptype', size: 26, weight: 700, color: INK, align: 'center' });
        if (this.state === 'wifi') {
          ops.push({ op: 'text', x: CX, y: 404, text: 'connecting to wi-fi…', size: 15, color: MUTED, align: 'center' });
        }
        break;
      }

      case 'homescreen': {
        const projects = this.host.projects();
        this.statusBar(ops, 'ptype');
        regions.push({ x: CX - 72, y: 34, w: 144, h: 122, id: 'customize' });
        ops.push({ op: 'pip', cx: CX, cy: 92, size: 110, state: 'idle', enter });
        ops.push({ op: 'text', x: CX, y: 154, text: this.appearance.name, size: 17, weight: 700, color: INK, align: 'center' });
        ops.push({
          op: 'text',
          x: CX,
          y: 174,
          text: `${projects.length} project${projects.length === 1 ? '' : 's'}`,
          size: 13,
          color: MUTED,
          align: 'center',
        });
        const visible = Math.min(projects.length, 3);
        for (let i = 0; i < visible; i++) {
          const y = 188 + i * 90;
          regions.push({ x: 40, y, w: 400, h: 78, id: `proj:${i}` });
          this.tile(ops, y, projects[i], i === this.focused);
        }
        ops.push({ op: 'text', x: CX, y: 466, text: 'tap to customize · hold to capture', size: 12, color: MUTED, align: 'center' });
        break;
      }

      case 'project': {
        const p = this.focusedProject();
        regions.push({ x: 0, y: 0, w: SCREEN, h: SCREEN, id: 'back' });
        if (!p) break;
        const pr = progressOf(p);
        this.header(ops, truncate(p.title, 26), `${Math.round(pr.fraction * 100)}%`);

        const actions = this.host.actions(p.id);
        const now = this.host.now();
        const oy = -this.scroll;
        const top = CONTENT_TOP;
        const bot = FOOTER_TOP;
        const visible = (y: number, h: number) => y + h > top && y < bot;
        let c = top + 4;

        // 1 · tasks
        ops.push({ op: 'text', x: 28, y: c + 12, text: 'tasks', size: 12, color: MUTED, align: 'left' });
        ops.push({ op: 'text', x: SCREEN - 28, y: c + 12, text: `${pr.done}/${pr.total} done`, size: 12, color: MUTED, align: 'right' });
        c += 26;
        const cardH = 58;
        for (const todo of p.todos) {
          const y = c + oy;
          if (visible(y, cardH)) {
            regions.push({ x: 24, y, w: 432, h: cardH, id: `task:${todo.id}` });
            this.taskCard(ops, y, todo);
          }
          c += cardH + 10;
        }

        // 2 · actions Pip has taken
        c += 6;
        ops.push({ op: 'text', x: 28, y: c + 12, text: `${this.appearance.name.toLowerCase()}'s actions`, size: 12, color: MUTED, align: 'left' });
        c += 26;
        const cols = 5;
        const cell = 64;
        const startX = (SCREEN - cols * cell) / 2 + cell / 2;
        const shown = actions.slice(0, 10);
        let tooltip: { cx: number; cy: number; label: string } | null = null;
        shown.forEach((action, i) => {
          const cx = startX + (i % cols) * cell;
          const y = c + Math.floor(i / cols) * cell + oy;
          const cy = y + cell / 2 - 6;
          if (visible(y, cell)) {
            const id = `act:p:${i}`;
            regions.push({ x: cx - 22, y: cy - 22, w: 44, h: 44, id });
            ops.push({ op: 'icon', cx, cy, r: 19, kind: action.kind, active: i === 0 });
            if (this.hoverId === id) {
              tooltip = { cx, cy, label: action.label };
              this.tooltip = action.label;
            }
          }
        });
        c += Math.max(1, Math.ceil(shown.length / cols)) * cell;

        // 3 · time remaining
        c += 6;
        ops.push({ op: 'text', x: 28, y: c + 12, text: 'time remaining', size: 12, color: MUTED, align: 'left' });
        c += 28;
        const rows: Array<[string, string]> = [
          [humanize(p.target_finish - now), 'to target finish'],
          [humanize(p.due - now), 'until due'],
          [`${p.buffer_hours}h`, 'buffer, scope flexes'],
        ];
        for (const [time, label] of rows) {
          const y = c + oy;
          if (visible(y, 36)) {
            ops.push({ op: 'text', x: 28, y: y + 24, text: time, size: 23, weight: 700, color: INK, align: 'left' });
            ops.push({ op: 'text', x: SCREEN - 28, y: y + 22, text: label, size: 13, color: MUTED, align: 'right' });
          }
          c += 36;
        }

        this.maxScroll = Math.max(0, c + 8 - bot);
        this.continueFooter(regions, ops, projectContextRemaining(p));
        if (tooltip) this.drawTooltip(ops, tooltip);
        break;
      }

      case 'thread': {
        const thread = this.activeThread;
        regions.push({ x: 0, y: 0, w: SCREEN, h: SCREEN, id: 'back' });
        if (!thread) break;
        const project = this.focusedProject();
        this.header(ops, truncate(thread.title, 26), project ? truncate(project.title, 14) : 'thread');

        const oy = -this.scroll;
        const top = CONTENT_TOP;
        const bot = FOOTER_TOP;
        const visible = (y: number, h: number) => y + h > top && y < bot;
        let c = top + 4;

        const messages = [...thread.messages];
        if (this.threadStream) messages.push({ id: 'streaming', role: 'agent', text: `${this.threadStream} ▍`, ts: this.host.now() });

        for (const m of messages) {
          const lines = wrap(m.text, 44);
          const blockH = 20 + lines.length * 22 + 12;
          const y = c + oy;
          if (visible(y, blockH)) {
            ops.push({
              op: 'text',
              x: 28,
              y: y + 14,
              text: m.role === 'user' ? 'you' : this.appearance.name,
              size: 12,
              weight: 700,
              color: m.role === 'user' ? MUTED : INK,
              align: 'left',
            });
            lines.forEach((line, i) => ops.push({ op: 'text', x: 28, y: y + 36 + i * 22, text: line, size: 16, color: m.role === 'user' ? MUTED : INK, align: 'left' }));
          }
          c += blockH;
        }

        if (thread.actions.length) {
          c += 6;
          ops.push({ op: 'text', x: 28, y: c + 12, text: 'actions', size: 12, color: MUTED, align: 'left' });
          c += 24;
          const cols = 6;
          const cell = 56;
          const startX = (SCREEN - cols * cell) / 2 + cell / 2;
          let tooltip: { cx: number; cy: number; label: string } | null = null;
          thread.actions.slice(0, 12).forEach((action, i) => {
            const cx = startX + (i % cols) * cell;
            const y = c + Math.floor(i / cols) * cell + oy;
            const cy = y + cell / 2 - 6;
            if (visible(y, cell)) {
              const id = `act:t:${i}`;
              regions.push({ x: cx - 20, y: cy - 20, w: 40, h: 40, id });
              ops.push({ op: 'icon', cx, cy, r: 17, kind: action.kind });
              if (this.hoverId === id) {
                tooltip = { cx, cy, label: action.label };
                this.tooltip = action.label;
              }
            }
          });
          c += Math.ceil(thread.actions.slice(0, 12).length / cols) * cell;
          this.maxScroll = Math.max(0, c + 8 - bot);
          this.continueFooter(regions, ops, contextRemaining(thread));
          if (tooltip) this.drawTooltip(ops, tooltip);
          break;
        }

        this.maxScroll = Math.max(0, c + 8 - bot);
        this.continueFooter(regions, ops, contextRemaining(thread));
        break;
      }

      case 'listening': {
        const meter = 0.25 + 0.75 * Math.abs(Math.sin(this.t * 6));
        ops.push({ op: 'mark', cx: CX, cy: 208, r: 116, state: 'listening', progress, enter });
        ops.push({ op: 'arc', cx: CX, cy: 208, r: 148, w: 6, color: RAINBOW[3], start: -Math.PI / 2, end: -Math.PI / 2 + meter * Math.PI * 2 });
        ops.push({ op: 'text', x: CX, y: 356, text: 'Listening…', size: 23, weight: 600, color: INK, align: 'center' });
        ops.push({ op: 'text', x: CX, y: 466, text: 'release to file', size: 12, color: MUTED, align: 'center' });
        led = RAINBOW[3];
        break;
      }

      case 'capture': {
        ops.push({ op: 'mark', cx: CX, cy: 172, r: 92, state: 'brainstorming', progress, enter });
        ops.push({ op: 'text', x: CX, y: 314, text: firstLine(this.transcript), size: 19, color: INK, align: 'center' });
        ops.push({ op: 'text', x: CX, y: 350, text: `→ ${this.appearance.name} is filing to ${this.focusedProject()?.title ?? 'project'}`, size: 15, color: MUTED, align: 'center' });
        break;
      }

      case 'working': {
        ops.push({ op: 'mark', cx: CX, cy: 190, r: 110, state: 'working', progress, enter });
        ops.push({ op: 'text', x: CX, y: 356, text: this.lastSeed ? `Filed to ${this.focusedProject()?.title ?? 'project'}` : 'Filed', size: 21, weight: 600, color: INK, align: 'center' });
        ops.push({ op: 'text', x: CX, y: 388, text: `${this.appearance.name} is putting agents on it`, size: 15, color: MUTED, align: 'center' });
        led = EMBER;
        break;
      }

      case 'agent': {
        regions.push({ x: 0, y: 0, w: SCREEN, h: SCREEN, id: 'back' });
        this.statusBar(ops, this.appearance.name.toLowerCase());
        ops.push({ op: 'pip', cx: 62, cy: 86, size: 70, state: this.streaming ? 'working' : 'idle', enter });
        ops.push({ op: 'text', x: 112, y: 76, text: 'you', size: 12, color: MUTED, align: 'left' });
        wrap(this.prompt, 40)
          .slice(0, 2)
          .forEach((line, i) => ops.push({ op: 'text', x: 112, y: 98 + i * 20, text: line, size: 15, color: INK, align: 'left' }));
        ops.push({ op: 'line', x1: 28, y1: 140, x2: SCREEN - 28, y2: 140, color: HAIRLINE, w: 1 });
        ops.push({ op: 'text', x: 28, y: 164, text: this.appearance.name, size: 12, weight: 700, color: MUTED, align: 'left' });
        const lines = wrap(`${this.answer}${this.streaming ? ' ▍' : ''}`, 42);
        const shown = lines.slice(Math.max(0, lines.length - 11));
        if (!this.answer && this.streaming) {
          ops.push({ op: 'text', x: 28, y: 188, text: 'thinking…', size: 17, color: MUTED, align: 'left' });
        }
        shown.forEach((line, i) => ops.push({ op: 'text', x: 28, y: 188 + i * 26, text: line, size: 17, color: INK, align: 'left' }));
        ops.push({ op: 'text', x: CX, y: 466, text: 'type in the panel · double-press for home', size: 12, color: MUTED, align: 'center' });
        led = this.streaming ? RAINBOW[4] : INK;
        break;
      }

      case 'customize': {
        regions.push({ x: 0, y: 0, w: SCREEN, h: SCREEN, id: 'back' });
        this.statusBar(ops, 'customize');
        ops.push({ op: 'text', x: CX, y: 72, text: this.appearance.name, size: 22, weight: 700, color: INK, align: 'center' });
        ops.push({ op: 'pip', cx: CX, cy: 150, size: 118, state: 'idle', enter: 1 });
        this.tab(ops, regions, CX - 150, 196, 'colors', 'Colors');
        this.tab(ops, regions, CX + 10, 196, 'eyes', 'Eyes');

        if (this.customizeTab === 'colors') {
          const cols = 4;
          const cw = 96;
          const startX = CX - ((cols - 1) * cw) / 2;
          PALETTE_IDS.forEach((id, i) => {
            const cx = startX + (i % cols) * cw;
            const cy = 266 + Math.floor(i / cols) * 62;
            const sel = this.appearance.palette === id;
            regions.push({ x: cx - 30, y: cy - 18, w: 60, h: 52, id: `swatch:${id}` });
            if (sel) ops.push({ op: 'circle', cx, cy, r: 20, color: INK });
            ops.push({ op: 'circle', cx, cy, r: 16, color: PIP_PALETTES[id][2] });
            ops.push({ op: 'text', x: cx, y: cy + 34, text: PALETTE_NAMES[id], size: 11, weight: sel ? 700 : 400, color: sel ? INK : MUTED, align: 'center' });
          });
        } else {
          const cols = 5;
          const cw = 80;
          const startX = CX - ((cols - 1) * cw) / 2;
          EYE_IDS.forEach((style, i) => {
            const cx = startX + (i % cols) * cw;
            const cy = 288 + Math.floor(i / cols) * 64;
            const sel = this.appearance.eyes === style;
            const inset = sel ? 3 : 1;
            regions.push({ x: cx - 34, y: cy - 24, w: 68, h: 52, id: `eyes:${style}` });
            ops.push({ op: 'rect', x: cx - 34, y: cy - 24, w: 68, h: 48, color: sel ? INK : HAIRLINE, r: 14 });
            ops.push({ op: 'rect', x: cx - 34 + inset, y: cy - 24 + inset, w: 68 - 2 * inset, h: 48 - 2 * inset, color: '#FFFFFF', r: 14 - inset });
            ops.push({ op: 'eyes', cx, cy: cy - 6, h: 22, style });
            ops.push({ op: 'text', x: cx, y: cy + 20, text: EYE_NAMES[style], size: 10, weight: sel ? 700 : 400, color: sel ? INK : MUTED, align: 'center' });
          });
        }
        ops.push({ op: 'text', x: CX, y: 466, text: 'tap to customize · double-press for home', size: 12, color: MUTED, align: 'center' });
        break;
      }

      case 'offline': {
        regions.push({ x: 0, y: 0, w: SCREEN, h: SCREEN, id: 'retry' });
        this.statusBar(ops, 'offline');
        ops.push({ op: 'mark', cx: CX, cy: 206, r: 100, state: 'idle', progress, enter });
        ops.push({ op: 'text', x: CX, y: 352, text: 'Offline', size: 23, weight: 600, color: INK, align: 'center' });
        ops.push({ op: 'text', x: CX, y: 384, text: 'captures buffer to the SD card', size: 15, color: MUTED, align: 'center' });
        ops.push({ op: 'text', x: CX, y: 466, text: 'tap to retry', size: 12, color: MUTED, align: 'center' });
        haptics = false;
        break;
      }
    }

    return { ops, regions, led, haptics, appearance: this.appearance };
  }

  private header(ops: Op[], title: string, right: string) {
    ops.push({ op: 'text', x: 28, y: 42, text: title, size: 16, weight: 700, color: INK, align: 'left' });
    ops.push({ op: 'text', x: SCREEN - 28, y: 42, text: right, size: 14, color: MUTED, align: 'right' });
    ops.push({ op: 'line', x1: 24, y1: 56, x2: SCREEN - 24, y2: 56, color: HAIRLINE, w: 1 });
  }

  private taskCard(ops: Op[], y: number, todo: Todo) {
    const h = 58;
    ops.push({ op: 'rect', x: 24, y, w: 432, h, color: HAIRLINE, r: 16 });
    ops.push({ op: 'rect', x: 25, y: y + 1, w: 430, h: h - 2, color: '#FFFFFF', r: 15 });
    const dot = todo.state === 'done' ? RAINBOW[2] : todo.state === 'overdue' ? EMBER : RAINBOW[3];
    ops.push({ op: 'circle', cx: 48, cy: y + h / 2, r: 5, color: dot });
    ops.push({ op: 'text', x: 66, y: y + 24, text: truncate(todo.title, 30), size: 15, weight: 600, color: INK, align: 'left' });
    const sub = `${todo.state}${todo.estimate ? ` · ~${todo.estimate}h` : ''}${todo.tested_by ? ' · tested' : ''}`;
    ops.push({ op: 'text', x: 66, y: y + 44, text: sub, size: 12, color: MUTED, align: 'left' });
    ops.push({ op: 'text', x: 440, y: y + h / 2 + 7, text: '›', size: 22, color: MUTED, align: 'right' });
  }

  /** A small dark bubble above (or below) an icon describing what Pip did. */
  private drawTooltip(ops: Op[], tip: { cx: number; cy: number; label: string }) {
    const w = Math.min(SCREEN - 24, tip.label.length * 6.2 + 26);
    const x = Math.max(12, Math.min(SCREEN - 12 - w, tip.cx - w / 2));
    let y = tip.cy - 19 - 32;
    if (y < CONTENT_TOP) y = tip.cy + 19 + 10;
    ops.push({ op: 'rect', x, y, w, h: 30, color: INK, r: 10 });
    ops.push({ op: 'text', x: x + w / 2, y: y + 20, text: tip.label, size: 12, color: '#FFFFFF', align: 'center' });
  }

  /** Pinned footer: a Continue button plus a remaining-context ring. */
  private continueFooter(regions: Region[], ops: Op[], contextLeft: number) {
    regions.push({ x: 24, y: 430, w: 296, h: 46, id: 'continue' });
    ops.push({ op: 'rect', x: 24, y: 430, w: 296, h: 46, color: INK, r: 23 });
    ops.push({ op: 'text', x: 24 + 148, y: 459, text: 'Continue', size: 16, weight: 600, color: '#FFFFFF', align: 'center' });

    const cx = 394;
    const cy = 453;
    ops.push({ op: 'progress', cx, cy, r: 20, w: 6, value: contextLeft });
    ops.push({ op: 'text', x: cx, y: cy + 5, text: `${Math.round(contextLeft * 100)}`, size: 13, weight: 700, color: INK, align: 'center' });
    ops.push({ op: 'text', x: cx, y: 485, text: 'context left', size: 9, color: MUTED, align: 'center' });
  }

  private tab(ops: Op[], regions: Region[], x: number, y: number, id: CustomizeTab, label: string) {
    const sel = this.customizeTab === id;
    regions.push({ x, y, w: 140, h: 34, id: `tab:${id}` });
    ops.push({ op: 'rect', x, y, w: 140, h: 34, color: sel ? INK : HAIRLINE, r: 17 });
    ops.push({ op: 'text', x: x + 70, y: y + 22, text: label, size: 14, weight: 600, color: sel ? '#FFFFFF' : MUTED, align: 'center' });
  }

  private tile(ops: Op[], y: number, project: Project, focused: boolean) {
    const pr = progressOf(project);
    ops.push({ op: 'rect', x: 40, y, w: 400, h: 78, color: HAIRLINE, r: 20 });
    ops.push({ op: 'rect', x: 41, y: y + 1, w: 398, h: 76, color: '#FFFFFF', r: 19 });
    ops.push({ op: 'progress', cx: 84, cy: y + 39, r: 24, w: 8, value: pr.fraction });
    ops.push({ op: 'text', x: 84, y: y + 44, text: `${Math.round(pr.fraction * 100)}`, size: 13, weight: 600, color: INK, align: 'center' });
    ops.push({ op: 'text', x: 124, y: y + 34, text: project.title, size: 18, weight: 600, color: INK, align: 'left' });
    ops.push({ op: 'text', x: 124, y: y + 57, text: `${pr.timely} timely · ${pr.overdue} overdue`, size: 13, color: MUTED, align: 'left' });
    if (focused) ops.push({ op: 'circle', cx: 416, cy: y + 39, r: 4, color: INK });
  }

  private statusBar(ops: Op[], label: string) {
    ops.push({ op: 'text', x: 28, y: 40, text: label, size: 14, color: MUTED, align: 'left' });
    ops.push({ op: 'text', x: SCREEN - 28, y: 40, text: '•••', size: 14, color: MUTED, align: 'right' });
  }
}

function humanize(ms: number): string {
  if (ms <= 0) return 'now';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.round((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function firstLine(text: string): string {
  const t = text.trim();
  if (!t) return '…';
  const cut = t.length > 40 ? `${t.slice(0, 39)}…` : t;
  return `“${cut}”`;
}

function wrap(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && (line + ' ' + word).length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}
