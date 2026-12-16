import { afterEach, expect, it, vi } from 'vitest';
import { makePhoto, openFile, startPreview } from '../src/camera';

afterEach(() => vi.unstubAllGlobals());

function device() {
  const track = { stop: vi.fn(), onended: undefined as undefined | (() => void) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const player = { srcObject: null, play: vi.fn().mockResolvedValue(undefined) } as unknown as HTMLVideoElement;
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  const enumerateDevices = vi.fn().mockResolvedValue([{ kind: 'videoinput' }, { kind: 'videoinput' }]);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices } });
  const status = vi.fn();
  const flip = vi.fn();
  return { track, stream, player, getUserMedia, status, flip };
}

it('prefers the rear camera, never requests audio and releases the stream on cleanup', async () => {
  const { player, getUserMedia, status, flip, track, stream } = device();
  const stop = startPreview(player, false, status, flip);
  await vi.waitFor(() => expect(flip).toHaveBeenCalledWith(true));
  expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({
    audio: false, video: expect.objectContaining({ facingMode: { ideal: 'environment' } }),
  }));
  expect(player.srcObject).toBe(stream);
  expect(status).toHaveBeenLastCalledWith('live');
  stop();
  expect(player.srcObject).toBeNull();
  expect(track.stop).toHaveBeenCalledOnce();
});

it('stops a stream that arrives after leaving the camera screen', async () => {
  const { player, getUserMedia, status, flip, track, stream } = device();
  let grant!: (value: unknown) => void;
  getUserMedia.mockReturnValueOnce(new Promise(resolve => { grant = resolve; }));
  const stop = startPreview(player, false, status, flip);
  await Promise.resolve();
  expect(getUserMedia).toHaveBeenCalledOnce();
  stop();
  grant(stream);
  await vi.waitFor(() => expect(track.stop).toHaveBeenCalledOnce());
  expect(player.play).not.toHaveBeenCalled();
  expect(status).not.toHaveBeenCalledWith('live');
});

it('handles a blocked camera without displaying a live feed', async () => {
  const { player, getUserMedia, status, flip } = device();
  getUserMedia.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));
  const stop = startPreview(player, true, status, flip);
  await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith('blocked'));
  expect(player.play).not.toHaveBeenCalled();
  expect(player.srcObject).toBeNull();
  stop();
});

it('re-encodes a full camera frame as a resized JPEG and rejects empty frames', () => {
  class VideoFrame { videoWidth = 1920; videoHeight = 1080; }
  const drawImage = vi.fn();
  const canvas = { getContext: () => ({ drawImage }), toDataURL: vi.fn(() => 'jpeg') };
  vi.stubGlobal('HTMLVideoElement', VideoFrame);
  vi.stubGlobal('document', { createElement: () => canvas });
  const frame = new VideoFrame();
  expect(makePhoto(frame as HTMLVideoElement)).toBe('jpeg');
  expect(drawImage).toHaveBeenCalledWith(frame, 0, 0, 1440, 810);
  expect(canvas.toDataURL).toHaveBeenCalledWith('image/jpeg', expect.any(Number));
  frame.videoHeight = 0;
  expect(() => makePhoto(frame as HTMLVideoElement)).toThrow();
});

it('rejects oversized files and non-photo uploads before decoding', async () => {
  await expect(openFile({ size: 26 * 1024 * 1024 } as File)).rejects.toThrow('25 MB');
  await expect(openFile({ type: 'text/plain' } as File)).rejects.toThrow('JPEG');
});
