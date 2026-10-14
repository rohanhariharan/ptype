import type { ActionKind, EyeStyle, MarkState, PipAppearance } from './types';

export type Align = 'left' | 'center' | 'right';

export type Op =
  | { op: 'clear'; color: string }
  | { op: 'rect'; x: number; y: number; w: number; h: number; color: string; r?: number }
  | { op: 'circle'; cx: number; cy: number; r: number; color: string }
  | { op: 'arc'; cx: number; cy: number; r: number; w: number; color: string; start: number; end: number }
  | { op: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; w: number }
  | {
      op: 'text';
      x: number;
      y: number;
      text: string;
      size: number;
      color: string;
      weight?: number;
      align?: Align;
    }
  | { op: 'mark'; cx: number; cy: number; r: number; state: MarkState; progress: number; enter?: number }
  | { op: 'progress'; cx: number; cy: number; r: number; w: number; value: number }
  | { op: 'pip'; cx: number; cy: number; size: number; state: MarkState; enter?: number }
  | { op: 'eyes'; cx: number; cy: number; h: number; style: EyeStyle }
  | { op: 'icon'; cx: number; cy: number; r: number; kind: ActionKind; active?: boolean };

/** A tappable area on the screen. The emulator maps clicks to `action(id)`. */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
  id: string;
}

export interface Frame {
  ops: Op[];
  regions: Region[];
  led: string;
  haptics: boolean;
  appearance: PipAppearance;
}

export const SCREEN = 480;
