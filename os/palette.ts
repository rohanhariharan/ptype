import type { EyeStyle, PaletteId } from './types';

export const INK = '#131316';
export const EMBER = '#FF5B2E';
export const PAPER = '#F6F4EF';
export const MUTED = 'rgba(19,19,22,0.45)';
export const HAIRLINE = 'rgba(19,19,22,0.12)';

export const RAINBOW = ['#FFB59E', '#FFE2A0', '#B7F0C8', '#A6E8FF', '#C3B8FF'];

/** Pip's body ramps. Each runs bottom (light/warm) to top (deep). */
export const PIP_PALETTES: Record<PaletteId, string[]> = {
  rainbow: RAINBOW,
  sunset: ['#FFE0A0', '#FFC08A', '#FF9A66', '#FF6A3D', '#D8451E'],
  ocean: ['#CFF3FF', '#A6E8FF', '#7CC7F0', '#4B9BD8', '#2E6FB0'],
  mint: ['#E4FAEC', '#B7F0C8', '#8FE0B0', '#5CC38F', '#2F8F66'],
  grape: ['#EFE6FF', '#D3C6FF', '#B3A0FF', '#8C6DE8', '#5A3FBE'],
  mono: ['#FFFFFF', '#E2E2E6', '#C2C2C8', '#9A9AA2', '#6A6A72'],
  candy: ['#FFE3F1', '#FFC2E0', '#FF9BD1', '#F56BB8', '#C43E93'],
  forest: ['#E7F6DC', '#C3E8A8', '#93D06E', '#5FA83E', '#2F6B22'],
  ember: ['#FFF3C4', '#FFD48A', '#FF9E4F', '#FF5B2E', '#B8300F'],
  ice: ['#F0FEFF', '#C7F2FA', '#8FD9EC', '#4FA9CC', '#2A6E93'],
  sand: ['#FFF3E0', '#F3D9AE', '#E0B57C', '#C08A4E', '#8A5A2B'],
  midnight: ['#DDE3FF', '#A9B4F0', '#727FD6', '#454FA0', '#1E2358'],
};

export const PALETTE_IDS: PaletteId[] = [
  'rainbow',
  'sunset',
  'ocean',
  'mint',
  'grape',
  'mono',
  'candy',
  'forest',
  'ember',
  'ice',
  'sand',
  'midnight',
];

export const PALETTE_NAMES: Record<PaletteId, string> = {
  rainbow: 'Rainbow',
  sunset: 'Sunset',
  ocean: 'Ocean',
  mint: 'Mint',
  grape: 'Grape',
  mono: 'Mono',
  candy: 'Candy',
  forest: 'Forest',
  ember: 'Ember',
  ice: 'Ice',
  sand: 'Sand',
  midnight: 'Midnight',
};

export const EYE_IDS: EyeStyle[] = ['pill', 'round', 'dot', 'wide', 'sleepy', 'wink', 'happy', 'star', 'heart', 'angry'];

export const EYE_NAMES: Record<EyeStyle, string> = {
  pill: 'Pill',
  round: 'Round',
  dot: 'Dot',
  wide: 'Wide',
  sleepy: 'Sleepy',
  wink: 'Wink',
  happy: 'Happy',
  star: 'Star',
  heart: 'Heart',
  angry: 'Angry',
};
