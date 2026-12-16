import { FlockTracker, padded, passLimit, type Box, type Detection, type Marker, type Sighting } from './flock';

export type Source = 'camera' | 'video' | 'photo';
export type ScanFrame = { photos: Sighting[]; markers: Marker[]; ratio: number; seconds: number };
export type ScanCallbacks = {
  onFrame: (frame: ScanFrame) => void;
  onFinish: (photos: Sighting[], message?: string) => void;
  onError: (message: string) => void;
};

function jpeg(frame: HTMLCanvasElement, limit: number, box: Box = { x: 0, y: 0, w: 1, h: 1 }) {
  const crop = document.createElement('canvas');
  const w = box.w * frame.width;
  const h = box.h * frame.height;
  const scale = Math.min(1, limit / Math.max(w, h));
  crop.width = Math.max(1, Math.round(w * scale));
  crop.height = Math.max(1, Math.round(h * scale));
  crop.getContext('2d', { alpha: false })!.drawImage(frame,
    box.x * frame.width, box.y * frame.height, w, h, 0, 0, crop.width, crop.height);
  return crop.toDataURL('image/jpeg', 0.86);
}

export function scan(
  media: HTMLVideoElement | HTMLImageElement,
  source: Source,
  callbacks: ScanCallbacks,
) {
  const video = media instanceof HTMLVideoElement ? media : null;
  const frame = document.createElement('canvas');
  const tracker = new FlockTracker();
  const gallery = new Map<number, Sighting>();
  const worker = new Worker(new URL('./detect.worker.ts', import.meta.url), { type: 'module' });
  let stopped = false;
  let seconds = 0;
  let start = 0;
  let lastSample = 0;
  let timer: number;
  let timeout: number;

  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(timeout);
    worker.terminate();
    if (source === 'video') video?.pause();
  }

  function fail() {
    if (stopped) return;
    stop();
    const message = 'Automatic capture stopped. Try this scan again or upload a close-up photo.';
    if (gallery.size) callbacks.onFinish([...gallery.values()], message);
    else callbacks.onError(message);
  }

  async function sample() {
    if (stopped) return;
    try {
      if (video && (video.readyState < 2 || video.seeking)) {
        if (video.error) return fail();
        timer = window.setTimeout(sample, 100);
        return;
      }
      const width = video?.videoWidth ?? (media as HTMLImageElement).naturalWidth;
      const height = video?.videoHeight ?? (media as HTMLImageElement).naturalHeight;
      if (!width || !height) return fail();
      const scale = Math.min(1, 1600 / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      if (frame.width !== w || frame.height !== h) {
        frame.width = w;
        frame.height = h;
      }
      lastSample = performance.now();
      seconds = source === 'camera' ? (lastSample - start) / 1000 : video?.currentTime ?? 0;
      frame.getContext('2d', { alpha: false })!.drawImage(media, 0, 0, w, h);
      // Keep this exact frame until the detector replies, even while the video keeps playing.
      const bitmap = await createImageBitmap(frame);
      if (stopped) return bitmap.close();
      worker.postMessage(bitmap, [bitmap]);
    } catch {
      fail();
    }
  }

  function collect(detections: Detection[]) {
    const markers = tracker.update(detections, seconds, source === 'photo');
    let scene: string | undefined;
    for (const { id, box, capture } of markers) {
      if (!capture) continue;
      // One copy of the wider view is shared by every bird from the same frame.
      scene ??= jpeg(frame, 960);
      gallery.set(id, { id, seconds, box, photo: jpeg(frame, 1024, padded(box)), scene });
    }
    const photos = [...gallery.values()];
    callbacks.onFrame({ photos, markers, ratio: frame.width / frame.height, seconds });
    if (photos.length >= passLimit || source === 'photo' || (source === 'video' && video?.ended)) {
      stop();
      const message = photos.length >= passLimit
        ? 'This pass is full. Start a new scan for the rest of the pen.' : undefined;
      callbacks.onFinish(photos, message);
      return;
    }
    // Never queue extra frames on slower devices.
    timer = window.setTimeout(sample, Math.max(0, 300 - (performance.now() - lastSample)));
  }

  worker.onerror = fail;
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }: MessageEvent<{ ready?: boolean; birds?: Detection[] }>) => {
    if (stopped) return;
    clearTimeout(timeout);
    timeout = window.setTimeout(fail, 20000);
    if (data.ready) {
      start = performance.now();
      if (source === 'video' && video) {
        video.play().then(sample).catch(fail);
      } else void sample();
    } else if (data.birds) {
      try { collect(data.birds); } catch { fail(); }
    } else fail();
  };
  timeout = window.setTimeout(fail, 60000);
  return stop;
}
