/**
 * Standard MediaPipe Holistic landmark topology definitions and robotic palettes.
 * Hands: 21 landmarks each, full palm outline + distinct bright finger bones.
 * Face: 468 mesh (+10 iris 468–477) with jawline, nose bridge/nostrils, brows,
 * eyes, irises, lips, and canonical triangulation tessellation.
 * Pose: 33 full-body skeletal landmarks with rainbow/gradient bones.
 */

export const HAND_PALM_COLOR = '#cbd5e1';

export const FINGER_GROUPS: ReadonlyArray<{
  name: string;
  color: string;
  glow: string;
  tip: number;
  indices: readonly number[];
  connections: ReadonlyArray<[number, number]>;
}> = [
  {
    name: 'Thumb',
    color: '#ff6b6b', // Coral Red
    glow: '#ff4757',
    tip: 4,
    indices: [1, 2, 3, 4],
    connections: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    name: 'Index',
    color: '#fbbf24', // Vivid Amber Gold
    glow: '#f59e0b',
    tip: 8,
    indices: [5, 6, 7, 8],
    connections: [
      [0, 5],
      [5, 6],
      [6, 7],
      [7, 8],
    ],
  },
  {
    name: 'Middle',
    color: '#34d399', // Neon Emerald
    glow: '#10b981',
    tip: 12,
    indices: [9, 10, 11, 12],
    connections: [
      [0, 9],
      [9, 10],
      [10, 11],
      [11, 12],
    ],
  },
  {
    name: 'Ring',
    color: '#38bdf8', // Electric Sky Cyan
    glow: '#0ea5e9',
    tip: 16,
    indices: [13, 14, 15, 16],
    connections: [
      [0, 13],
      [13, 14],
      [14, 15],
      [15, 16],
    ],
  },
  {
    name: 'Pinky',
    color: '#c084fc', // Bright Violet
    glow: '#a855f7',
    tip: 20,
    indices: [17, 18, 19, 20],
    connections: [
      [0, 17],
      [17, 18],
      [18, 19],
      [19, 20],
    ],
  },
];

// Full robotic palm perimeter outline (wrist -> thumb base -> knuckles -> wrist)
export const HAND_PALM_OUTLINE: readonly number[] = [0, 1, 5, 9, 13, 17];
export const HAND_PALM_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 5],
  [5, 9],
  [9, 13],
  [13, 17],
  [17, 0],
];

export const HAND_FINGERTIP_INDICES = new Set<number>([4, 8, 12, 16, 20]);

// Standard MediaPipe FaceMesh contour loops & robotic anatomical wireframe
export const FACE_OVAL_LOOP: readonly number[] = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379,
  378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162,
  21, 54, 103, 67, 109,
];

// Defined lower jawline segment (ear to chin to ear) for robotic crispness
export const JAWLINE_PATH: readonly number[] = [
  234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365,
  397, 288, 361, 323, 454,
];

// Nose ridge, tip, base, and nostrils
export const NOSE_BRIDGE_PATH: readonly number[] = [168, 6, 197, 195, 5, 4, 1, 19, 94, 2];
export const NOSE_WING_LEFT: readonly number[] = [193, 122, 196, 3, 51, 45, 44, 1, 2];
export const NOSE_WING_RIGHT: readonly number[] = [417, 351, 419, 248, 281, 275, 274, 1, 2];
export const NOSE_BASE_PATH: readonly number[] = [98, 97, 2, 326, 327];

// Fallback robotic structural wireframe if CDN tessellation list is unavailable
export const FACE_ROBOT_STRUTS: ReadonlyArray<readonly number[]> = [
  [10, 151, 9, 8, 168], // forehead centerline
  [234, 127, 162, 21, 54, 103, 67, 109, 10], // left brow arch
  [454, 356, 389, 251, 284, 332, 297, 338, 10], // right brow arch
  [234, 116, 117, 118, 119, 120, 121, 128, 245, 193], // left zygomatic arc
  [454, 345, 346, 347, 348, 349, 350, 357, 465, 417], // right zygomatic arc
  [234, 123, 50, 205, 98], // left cheek brace
  [454, 352, 280, 425, 327], // right cheek brace
  [61, 207, 187, 123, 116], // left nasolabial / cheek
  [291, 427, 411, 352, 345], // right nasolabial / cheek
  [152, 175, 199, 200, 18, 17], // chin centerline
  [152, 148, 176, 140, 170, 211, 61], // left mandible strut
  [152, 377, 400, 369, 395, 431, 291], // right mandible strut
];

export const LEFT_EYE_LOOP: readonly number[] = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
];

export const RIGHT_EYE_LOOP: readonly number[] = [
  362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384,
  398,
];

export const LEFT_EYEBROW_PATH: readonly number[] = [
  70, 63, 105, 66, 107, 55, 65, 52, 53, 46,
];

export const RIGHT_EYEBROW_PATH: readonly number[] = [
  300, 293, 334, 296, 336, 285, 295, 282, 283, 276,
];

// Iris landmark loops (468..477 when Holistic outputs iris refinement)
export const LEFT_IRIS_LOOP: readonly number[] = [469, 470, 471, 472];
export const LEFT_IRIS_CENTER = 468;
export const RIGHT_IRIS_LOOP: readonly number[] = [474, 475, 476, 477];
export const RIGHT_IRIS_CENTER = 473;

export const LIPS_OUTER_LOOP: readonly number[] = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37,
  39, 40, 185,
];

export const LIPS_INNER_LOOP: readonly number[] = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82,
  81, 80, 191,
];

export const LIP_CORNERS: readonly number[] = [61, 291];

// Full 33-landmark MediaPipe Pose skeleton connections with rainbow dual-tone hues
export const POSE_CONNECTIONS: ReadonlyArray<{
  from: number;
  to: number;
  startColor: string;
  endColor: string;
}> = [
  // Torso frame
  { from: 11, to: 12, startColor: '#38bdf8', endColor: '#a78bfa' },
  { from: 11, to: 23, startColor: '#38bdf8', endColor: '#34d399' },
  { from: 12, to: 24, startColor: '#a78bfa', endColor: '#f472b6' },
  { from: 23, to: 24, startColor: '#34d399', endColor: '#f472b6' },
  // Cross-chest structural rib bracing
  { from: 11, to: 24, startColor: 'rgba(56,189,248,0.3)', endColor: 'rgba(244,114,182,0.3)' },
  { from: 12, to: 23, startColor: 'rgba(167,139,250,0.3)', endColor: 'rgba(52,211,153,0.3)' },

  // Left arm (cyan -> emerald -> lime)
  { from: 11, to: 13, startColor: '#22d3ee', endColor: '#2dd4bf' },
  { from: 13, to: 15, startColor: '#2dd4bf', endColor: '#4ade80' },
  { from: 15, to: 17, startColor: '#4ade80', endColor: '#a3e635' },
  { from: 15, to: 19, startColor: '#4ade80', endColor: '#a3e635' },
  { from: 15, to: 21, startColor: '#4ade80', endColor: '#a3e635' },

  // Right arm (violet -> fuchsia -> rose)
  { from: 12, to: 14, startColor: '#a855f7', endColor: '#e879f9' },
  { from: 14, to: 16, startColor: '#e879f9', endColor: '#fb7185' },
  { from: 16, to: 18, startColor: '#fb7185', endColor: '#fb923c' },
  { from: 16, to: 20, startColor: '#fb7185', endColor: '#fb923c' },
  { from: 16, to: 22, startColor: '#fb7185', endColor: '#fb923c' },

  // Left leg (emerald -> sky -> indigo)
  { from: 23, to: 25, startColor: '#34d399', endColor: '#38bdf8' },
  { from: 25, to: 27, startColor: '#38bdf8', endColor: '#6366f1' },
  { from: 27, to: 29, startColor: '#6366f1', endColor: '#818cf8' },
  { from: 27, to: 31, startColor: '#6366f1', endColor: '#818cf8' },
  { from: 29, to: 31, startColor: '#818cf8', endColor: '#6366f1' },

  // Right leg (pink -> amber -> coral)
  { from: 24, to: 26, startColor: '#f472b6', endColor: '#fb923c' },
  { from: 26, to: 28, startColor: '#fb923c', endColor: '#facc15' },
  { from: 28, to: 30, startColor: '#facc15', endColor: '#fde047' },
  { from: 28, to: 32, startColor: '#facc15', endColor: '#fde047' },
  { from: 30, to: 32, startColor: '#fde047', endColor: '#facc15' },
];

export const POSE_MAIN_JOINTS = new Set<number>([
  11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28,
]);

export const POSE_JOINT_COLOR: Record<number, string> = {
  11: '#38bdf8',
  12: '#a855f7',
  13: '#2dd4bf',
  14: '#e879f9',
  15: '#4ade80',
  16: '#fb7185',
  23: '#34d399',
  24: '#f472b6',
  25: '#38bdf8',
  26: '#fb923c',
  27: '#818cf8',
  28: '#facc15',
};
