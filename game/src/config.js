// Sunset Ridge Grand Prix — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size. The whole circuit
// fits on screen at once: the track is the map, and the race is read at a glance.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A 3-lap race, six cars on the grid. */
export const TOTAL_LAPS = 3;
export const CAR_COUNT = 6;

/** The circuit, in travel order: a closed loop with a fast top straight, a
 *  hairpin at the right, an S-curve down the left and a long bottom straight
 *  where the start/finish line sits. The spline passes through every point. */
export const TRACK_POINTS = [
  { x: 300, y: 566 },
  { x: 640, y: 604 },
  { x: 990, y: 566 },
  { x: 1130, y: 440 },
  { x: 1152, y: 288 },
  { x: 1064, y: 158 },
  { x: 880, y: 108 },
  { x: 640, y: 128 },
  { x: 430, y: 108 },
  { x: 238, y: 176 },
  { x: 160, y: 320 },
  { x: 190, y: 470 },
];

export const TRACK = {
  width: 112,
  halfWidth: 56,
  /** Samples along the closed spline; more samples, smoother kerbs and walls. */
  samples: 720,
  /** Checkpoints, as fractions of one lap, in travel order. A lap only counts
   *  when every checkpoint has been passed before the line is crossed. */
  checkpoints: [0.25, 0.5, 0.75],
};

/** One car: 34 long, 18 wide on screen, drawn nose-first along its heading. */
export const CAR = {
  length: 34,
  width: 18,
  radius: 15,
  engineAccel: 300,
  brakeAccel: 520,
  reverseMax: 90,
  /** Top speed on tarmac, pixels per second. */
  topSpeed: 305,
  /** Top speed on the grass, where the car is dragged down hard. */
  grassTopSpeed: 135,
  /** How fast the car turns at full lock, radians per second at speed. */
  turnRate: 2.9,
  /** Drag on tarmac; the grass adds much more. */
  drag: 0.22,
  grassDrag: 1.15,
  offTrackPush: 260,
};

export const NITRO = {
  max: 100,
  drainPerSecond: 34,
  refillPerSecond: 7,
  accelBonus: 330,
  checkpointBonus: 12,
  padBonus: 30,
};

/** Boost pads: orange chevrons painted on the tarmac at these lap fractions. */
export const BOOST_PADS = [
  { along: 0.16, length: 46 },
  { along: 0.63, length: 46 },
];

/** Oil slicks: dark patches at these lap fractions, offset from the centreline. */
export const OIL_SLICKS = [
  { along: 0.38, lateral: -20, radius: 20 },
  { along: 0.86, lateral: 22, radius: 20 },
];

/** The six drivers. The player is first on the grid, last in pace only by a
 *  nose: the race is winnable, never handed over. */
export const DRIVERS = [
  { name: 'YOU', color: '#ffd21f', dark: '#b89100', topSpeed: 305, accel: 1.0, skill: 1.0, player: true },
  { name: 'MARA', color: '#e5484d', dark: '#8f1d20', topSpeed: 302, accel: 0.99, skill: 0.99, player: false },
  { name: 'JUNO', color: '#3b82f6', dark: '#1d4e9e', topSpeed: 298, accel: 0.98, skill: 0.97, player: false },
  { name: 'KIP', color: '#22c55e', dark: '#146c36', topSpeed: 294, accel: 0.97, skill: 0.95, player: false },
  { name: 'ROSA', color: '#c084fc', dark: '#6b21a8', topSpeed: 290, accel: 0.96, skill: 0.93, player: false },
  { name: 'DEX', color: '#f97316', dark: '#9a3412', topSpeed: 286, accel: 0.95, skill: 0.91, player: false },
];

/** Rubber-banding, kept gentle: a car far behind gains a little, a car far
 *  ahead loses a little, so the pack stays a race instead of a procession. */
export const RUBBER_BAND = { behindBonus: 0.07, aheadPenalty: 0.05, range: 500 };

export const PALETTE = {
  backdrop: '#0e1a12',
  grass: '#3d8b40',
  grassDark: '#357a37',
  grassLight: '#479a49',
  infield: '#2f7a33',
  asphalt: '#3a3e46',
  asphaltLight: '#43474f',
  edge: '#f2f2e9',
  centreLine: '#f7d54d',
  kerbRed: '#d93a3a',
  kerbWhite: '#f5f5ee',
  checkDark: '#141414',
  checkLight: '#ffffff',
  boost: '#ff8c1a',
  oil: '#1c1426',
  tree: '#1f6b2a',
  treeLight: '#2f9e3e',
  grandstand: '#8a93a3',
  grandstandRoof: '#5b6472',
  crowd: '#ffd21f',
  panel: 'rgba(12, 18, 24, 0.88)',
  panelEdge: '#ffd21f',
  text: '#f4f6f0',
  muted: '#b9c2b4',
  hud: 'rgba(10, 16, 20, 0.82)',
  speed: '#ffd21f',
  danger: '#ff5a4e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-ridge-grand-prix.best';
