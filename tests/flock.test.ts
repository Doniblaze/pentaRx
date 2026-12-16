import { describe, expect, it } from 'vitest';
import { isVideoFile, openVideoFile } from '../src/camera';
import { elapsed, FlockTracker, padded, positionOf } from '../src/flock';

describe('flock tracking and locator helpers', () => {
  it('tracks multiple birds across video frames and replaces captures only when quality improves', () => {
    const tracker = new FlockTracker();

    // First frame: high-confidence bird #1 gets immediate ID; low-confidence bird waits for confirmation.
    const first = tracker.update([
      { x: 0.12, y: 0.2, w: 0.25, h: 0.35, score: 0.78 },
      { x: 0.62, y: 0.55, w: 0.22, h: 0.3, score: 0.42 },
    ], 0.3);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ id: 1, capture: true });

    // Second frame: bird #1 keeps ID without redundant capture; second bird hits 2nd detection and gets ID #2.
    const second = tracker.update([
      { x: 0.13, y: 0.2, w: 0.25, h: 0.35, score: 0.77 },
      { x: 0.63, y: 0.55, w: 0.22, h: 0.3, score: 0.48 },
    ], 0.6);
    expect(second.map(m => ({ id: m.id, capture: m.capture }))).toEqual([
      { id: 1, capture: false },
      { id: 2, capture: true },
    ]);

    // Third frame: bird #1 is seen much larger and sharper, triggering a refreshed capture.
    const third = tracker.update([
      { x: 0.14, y: 0.18, w: 0.38, h: 0.48, score: 0.91 },
    ], 0.9);
    expect(third[0]).toMatchObject({ id: 1, capture: true });
  });

  it('describes bird positions and timestamps for locating chickens in the pen', () => {
    expect(positionOf({ x: 0.05, y: 0.08, w: 0.15, h: 0.15 })).toBe('Upper left');
    expect(positionOf({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 })).toBe('Center');
    expect(positionOf({ x: 0.72, y: 0.7, w: 0.2, h: 0.2 })).toBe('Lower right');
    expect(elapsed(65.8)).toBe('01:05');
  });

  it('pads bird crops within [0, 1] frame bounds', () => {
    const box = padded({ x: 0.02, y: 0.8, w: 0.3, h: 0.25 });
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(1);
    expect(box.y + box.h).toBeLessThanOrEqual(1);
  });

  it('identifies and validates uploaded video files', () => {
    expect(isVideoFile({ type: 'video/mp4', name: 'flock.mp4' } as File)).toBe(true);
    expect(isVideoFile({ type: '', name: 'flock.webm' } as File)).toBe(true);
    expect(isVideoFile({ type: 'image/jpeg', name: 'hen.jpg' } as File)).toBe(false);
    expect(() => openVideoFile({ size: 160 * 1024 * 1024, type: 'video/mp4' } as File)).toThrow('150 MB');
  });
});
