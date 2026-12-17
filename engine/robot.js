// SPDX-License-Identifier: GPL-2.0-only
// A top-down differential-drive robot with two bump switches, stepped once per clock tick.
// The FSM's outputs LF, LB, RF, RB drive the left and right wheels forward or back.

export const ARENA = {
  w: 420, h: 300,
  obstacles: [
    { x: 150, y: 90, w: 60, h: 60 },
    { x: 290, y: 190, w: 80, h: 30 },
    { x: 60, y: 220, w: 40, h: 40 },
  ],
};

export const ROBOT = { r: 14, speed: 9, turn: Math.PI / 6 };

export function startPose() { return { x: 70, y: 60, th: 0.35 }; }

function blocked(px, py, arena = ARENA) {
  if (px < 0 || py < 0 || px > arena.w || py > arena.h) return true;
  return arena.obstacles.some(o => px >= o.x && px <= o.x + o.w && py >= o.y && py <= o.y + o.h);
}

// Robot body overlaps a wall or obstacle?
function bodyHits(x, y, arena = ARENA) {
  const r = ROBOT.r;
  if (x - r < 0 || y - r < 0 || x + r > arena.w || y + r > arena.h) return true;
  return arena.obstacles.some(o => {
    const cx = Math.max(o.x, Math.min(x, o.x + o.w));
    const cy = Math.max(o.y, Math.min(y, o.y + o.h));
    return (x - cx) ** 2 + (y - cy) ** 2 < r * r;
  });
}

// Two bump skirts, each an arc across one half of the front, just outside the body.
const ARC = [10, 35, 60, 85].map(d => (d * Math.PI) / 180);
export function sensorPoints(p) {
  const d = ROBOT.r + 4;
  const pt = a => [p.x + d * Math.cos(p.th + a), p.y + d * Math.sin(p.th + a)];
  return { L: ARC.map(a => pt(-a)), R: ARC.map(a => pt(a)) };
}

export function bumpers(p, arena = ARENA) {
  const s = sensorPoints(p);
  return { L: s.L.some(q => blocked(...q, arena)) ? 1 : 0, R: s.R.some(q => blocked(...q, arena)) ? 1 : 0 };
}

const wheel = (f, b) => (f && !b ? 1 : b && !f ? -1 : 0);

// Move for one tick. y grows downward, so a positive heading change turns clockwise (to the robot's right).
export function move(p, outs, arena = ARENA) {
  const vl = wheel(outs.LF, outs.LB), vr = wheel(outs.RF, outs.RB);
  const v = ((vl + vr) / 2) * ROBOT.speed;
  const dth = ((vl - vr) / 2) * ROBOT.turn;
  const th = p.th + dth;
  const at = f => [p.x + f * v * Math.cos(th), p.y + f * v * Math.sin(th)];
  if (!bodyHits(...at(1), arena)) { const [x, y] = at(1); return { pose: { x, y, th }, collided: false }; }
  // Blocked: travel as far as possible, so the body ends up touching what it hit.
  let lo = 0, hi = 1;
  for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (bodyHits(...at(mid), arena)) hi = mid; else lo = mid; }
  const [x, y] = at(lo);
  return { pose: { x, y, th }, collided: v !== 0 };
}
