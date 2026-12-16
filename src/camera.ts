import { useEffect, useRef, useState } from 'react';

type CameraStatus = 'starting' | 'live' | 'paused' | 'blocked' | 'unavailable' | 'busy' | 'native';

export const cameraLabels: Record<CameraStatus, string> = {
  starting: 'Opening camera',
  live: 'Live camera',
  paused: 'Camera off',
  blocked: 'Camera blocked',
  unavailable: 'No camera found',
  busy: 'Camera unavailable',
  native: 'Camera off',
};

export const cameraHelp: Partial<Record<CameraStatus, string>> = {
  blocked: 'Allow camera access in your browser’s site settings, then try again.',
  unavailable: 'Connect a camera to try again, or upload a video or photo from your device.',
  busy: 'Close other apps using the camera and try again.',
  native: 'Record a flock video with your phone’s camera or choose a saved video or photo. Live scanning requires HTTPS and a supported browser.',
};

export function useCamera(enabled: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const [front, setFront] = useState(false);
  const [canFlip, setCanFlip] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    const onHide = () => setVisible(false);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onVisibility);
    };
  }, []);

  useEffect(() => {
    const player = video.current;
    if (!enabled || paused || !visible || !player) {
      setStatus('paused');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('native');
      return;
    }
    return startPreview(player, front, setStatus, setCanFlip);
  }, [attempt, enabled, front, paused, visible]);

  return {
    video, status, canFlip,
    pause: () => setPaused(true),
    flip: () => setFront(value => !value),
    start: () => {
      setPaused(false);
      setAttempt(value => value + 1);
    },
  };
}

export function startPreview(
  player: HTMLVideoElement,
  front: boolean,
  setStatus: (status: CameraStatus) => void,
  setCanFlip: (canFlip: boolean) => void,
) {
  let stopped = false;
  let stream: MediaStream | undefined;
  function release() {
    if (player.srcObject === stream) player.srcObject = null;
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
  }

  async function open() {
    if (stopped) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: front ? 'user' : 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      // A permission prompt can resolve after a file was chosen or the page was hidden.
      if (stopped) return release();
      stream.getVideoTracks()[0].onended = () => {
        if (stopped) return;
        stopped = true;
        release();
        setStatus('busy');
      };
      player.srcObject = stream;
      await player.play();
      if (stopped) return;
      setStatus('live');
      const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
      if (!stopped) setCanFlip((devices ?? []).filter(d => d.kind === 'videoinput').length > 1);
    } catch (error) {
      release();
      if (stopped) return;
      const name = error instanceof Error ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') setStatus('blocked');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') setStatus('unavailable');
      else setStatus('busy');
    }
  }
  setStatus('starting');
  // Avoid a duplicate permission request on a synchronous remount in development.
  queueMicrotask(() => void open());
  return () => {
    stopped = true;
    release();
  };
}

// Re-encoding strips EXIF (including location) and keeps the upload small.
export function makePhoto(source: HTMLVideoElement | HTMLImageElement): string {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!width || !height) throw new Error('No image');
  const factor = Math.min(1, 1440 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * factor));
  canvas.height = Math.max(1, Math.round(height * factor));
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Camera capture unavailable');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const jpeg = canvas.toDataURL('image/jpeg', 0.86);
  return jpeg.length < 3_000_000 ? jpeg : canvas.toDataURL('image/jpeg', 0.65);
}

export async function openFile(file: File): Promise<string> {
  if (file.size > 25 * 1024 * 1024) throw new Error('Please choose a photo smaller than 25 MB.');
  if (file.type && !/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type)) {
    throw new Error('Choose a photo in JPEG, PNG or WebP format.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return makePhoto(image);
  } catch {
    throw new Error('This photo could not be opened. Try a JPEG or PNG instead.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function isVideoFile(file: File): boolean {
  return /^video\//i.test(file.type) || (!file.type && /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name));
}

export function openVideoFile(file: File): string {
  if (file.size > 150 * 1024 * 1024) throw new Error('Please choose a video smaller than 150 MB.');
  if (file.type && !/^video\/(mp4|webm|quicktime|x-m4v|ogg|3gpp)$/i.test(file.type)) {
    throw new Error('Choose a video in MP4, WebM or MOV format.');
  }
  return URL.createObjectURL(file);
}
