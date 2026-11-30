// Look of the office furniture. The classic theme is the original neon office, untouched.
// The Sana'a theme keeps the working furniture where it is (desks, monitors, chairs, tables), so seats, paths and
// collisions do not change, and gives it timber, brass and basalt in place of navy, chrome and neon. The pieces
// that carry the character of a Sana'ani house (majlis seating, lanterns, carved timber) are drawn by the scene
// itself (src/world/shell.js) on the same floor space.
import type { Rect } from './nav';

/** Furniture the Sana'a scene replaces with its own. The floor space stays reserved either way. */
export type Piece = 'dividers' | 'ceoLounge' | 'ceoLamp' | 'pendant' | 'credenza' | 'loungeSeating' | 'stools' | 'coffeeSeating';

export interface ChairLook {
  back?: string;
  seat?: string;
  frame?: string;
}

export interface OfficeTheme {
  /** floor slab, the two walls, their trims and night-sky windows */
  shell: boolean;
  /** flat coloured rugs with glowing borders, and the wooden / dark floor insets of the rooms */
  rugs: boolean;
  /** recolours a furniture colour; anything not listed keeps its colour */
  tone: (hex: string) => string;
  /** extra floor spots the surrounding scene occupies */
  blocks: Rect[];
  replaced: ReadonlySet<Piece>;
  /** colours for a chair; anything left out keeps the classic colour */
  chair: (style: 'task' | 'exec' | 'meeting', head: boolean) => ChairLook;
}

export const CLASSIC_THEME: OfficeTheme = { shell: true, rugs: true, tone: (h) => h, blocks: [], replaced: new Set(), chair: () => ({}) };

const WOOD = '#7a5638', WALNUT = '#4a2f1f', DARK = '#3b2619', BRASS = '#c9a24a', RED = '#8f1d1b', CUSHION = '#a52a26', CREAM = '#e8dcc0', BASALT = '#4b4845';

// Keys are the literals used in office.ts (lower case). Department colours are upper case there, so they never match
// and keep their identity on screens, badges and desk dividers.
const SANAA_TONES: Record<string, string> = {
  // desks and tables
  '#e4e7ee': WOOD, '#eef0f4': WOOD, '#eceef3': WALNUT, '#2a303d': WALNUT, '#1e2436': WALNUT, '#2b3246': WALNUT,
  '#2a3040': DARK, '#2a3042': DARK, '#20263a': DARK, '#334155': DARK, '#1c1c22': DARK, '#262c3e': '#5a3b26',
  '#e2e8f0': CREAM,
  // partitions and frames: timber instead of aluminium
  '#aab4c8': '#5a3b26',
  // plant pots: fired clay
  '#e9e5dd': '#b0603a', '#3a3f4b': '#8f4526',
  // seating: majlis red with lighter cushions
  '#3b4766': RED, '#2f3852': RED, '#3c3a5e': RED, '#4b3a5c': '#7a1f1f', '#7c3aed': '#7a1f1f',
  '#3b4666': CUSHION, '#4a5a82': CUSHION, '#4d4a77': CUSHION,
  // lamps and metal: brass
  '#d4d4d8': BRASS,
  // neon trims: brass (the AI core keeps its own light, it is drawn untoned)
  '#22d3ee': BRASS, '#a78bfa': BRASS, '#7dd3fc': BRASS,
  // AI core platform: basalt steps, aged-brass posts. Logo wall: dark timber
  '#151a2b': '#3a3836', '#1b2136': BASALT, '#232a42': '#57534e', '#2f3756': BASALT, '#2a3150': '#8a6a2a', '#0c1020': '#24160e',
  // base colour that department tints are mixed into
  '#1b2133': '#2e2018',
};

const SANAA_REPLACED = new Set<Piece>(['dividers', 'ceoLounge', 'ceoLamp', 'pendant', 'credenza', 'loungeSeating', 'stools', 'coffeeSeating']);

export function sanaaTheme(blocks: Rect[]): OfficeTheme {
  return {
    shell: false,
    rugs: false,
    tone: (h) => SANAA_TONES[h] ?? h,
    blocks,
    replaced: SANAA_REPLACED,
    // meeting chairs: cream seats, majlis-red backs, brass legs; the chair at the head of the table is brass-backed
    chair: (style, head) => (style === 'meeting' ? { back: head ? '#b8892f' : RED, seat: CREAM, frame: BRASS } : style === 'exec' ? { frame: BRASS } : {}),
  };
}
