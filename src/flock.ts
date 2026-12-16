// Coordinates are fractions of the entire video frame, before it is fitted to the screen.
export type Box = { x: number; y: number; w: number; h: number };
export type Detection = Box & { score: number };
export type Marker = { id: number; box: Box };
export type Sighting = {
  id: number;
  seconds: number;
  photo: string;
  scene: string;
  box?: Box;
};

// Bound the in-memory gallery on phones. A full pass stops for review.
export const passLimit = 50;

export function overlap(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

export function padded(box: Box, margin = 0.13): Box {
  const x = Math.max(0, box.x - margin * box.w);
  const y = Math.max(0, box.y - margin * box.h);
  return {
    x, y,
    w: Math.min(1, box.x + (1 + margin) * box.w) - x,
    h: Math.min(1, box.y + (1 + margin) * box.h) - y,
  };
}

export function positionOf(box: Box) {
  const x = box.x + box.w / 2;
  const y = box.y + box.h / 2;
  const vertical = y < 1 / 3 ? 'Upper' : y > 2 / 3 ? 'Lower' : 'Middle';
  const horizontal = x < 1 / 3 ? 'left' : x > 2 / 3 ? 'right' : 'center';
  return vertical === 'Middle' && horizontal === 'center' ? 'Center' : vertical + ' ' + horizontal;
}

export function elapsed(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(n => String(n).padStart(2, '0')).join(':');
}

type Track = {
  id?: number;
  last: number;
  box: Detection;
  vx: number;
  vy: number;
  hits: number;
  best: number;
};

function match(track: Track, box: Box, time: number) {
  const prev = track.box;
  const dt = Math.min(time - track.last, 0.7);
  const prediction = { ...prev, x: prev.x + track.vx * dt, y: prev.y + track.vy * dt };
  const areaRatio = (prev.w * prev.h) / (box.w * box.h);
  if (areaRatio < 0.3 || areaRatio > 3.3) return 0;
  const distance = Math.hypot(
    (prediction.x + prev.w / 2 - box.x - box.w / 2) / Math.max(prev.w, box.w),
    (prediction.y + prev.h / 2 - box.y - box.h / 2) / Math.max(prev.h, box.h),
  );
  const iou = Math.max(overlap(prediction, box), overlap(prev, box) * 0.8);
  if (distance > 0.78 && iou < 0.24) return 0;
  return 0.7 * iou + 0.3 * Math.max(0, 1 - distance);
}

// Short-lived motion tracks only. Never identify a chicken across separate scans.
export class FlockTracker {
  private tracks: Track[] = [];
  private nextId = 1;

  update(input: Detection[], seconds: number, still = false) {
    this.tracks = this.tracks.filter(t => seconds - t.last <= 1.8);
    const boxes: Detection[] = [];
    for (const d of [...input].sort((a, b) => b.score - a.score)) {
      if (d.score < 0.28 || ![d.x, d.y, d.w, d.h, d.score].every(Number.isFinite)) continue;
      const box = { ...padded(d, 0), score: d.score };
      if (box.w <= 0 || box.h <= 0 || boxes.some(b => overlap(b, box) > 0.63)) continue;
      boxes.push(box);
    }
    // Assign each bird to at most one detection, regardless of the model's output order.
    const pairs = this.tracks.flatMap(track => boxes.map(box => ({
      track, box, score: match(track, box, seconds),
    }))).filter(pair => pair.score > 0).sort((a, b) => b.score - a.score);
    const used = new Set<Track>();
    const matches = new Map<Detection, Track>();
    for (const { track, box } of pairs) {
      if (used.has(track) || matches.has(box)) continue;
      used.add(track);
      matches.set(box, track);
    }

    const visible: (Marker & { capture: boolean })[] = [];
    for (const box of boxes) {
      let t = matches.get(box);
      if (!t) {
        t = { box, last: seconds, vx: 0, vy: 0, hits: 0, best: 0 };
        this.tracks.push(t);
      } else {
        const dt = Math.max(0.1, seconds - t.last);
        t.vx = t.vx * 0.3 + 0.7 * (box.x + box.w / 2 - t.box.x - t.box.w / 2) / dt;
        t.vy = t.vy * 0.3 + 0.7 * (box.y + box.h / 2 - t.box.y - t.box.h / 2) / dt;
      }
      t.box = box;
      t.last = seconds;
      t.hits++;
      if (!t.id && (still || t.hits >= 2 || box.score >= 0.62) && this.nextId <= passLimit) {
        t.id = this.nextId++;
      }
      if (!t.id) continue;
      const edge = Math.min(box.x, box.y, 1 - box.x - box.w, 1 - box.y - box.h);
      const quality = box.score * Math.sqrt(box.w * box.h) * (edge < 0.014 ? 0.6 : 1);
      const capture = quality > t.best * 1.1;
      if (capture) t.best = quality;
      visible.push({ id: t.id, box, capture });
    }
    return visible;
  }
}
