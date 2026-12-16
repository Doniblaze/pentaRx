import { ObjectDetector } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import type { Detection } from './flock';

// The worker gets a copy of one sampled frame at a time. No network inference.
async function initialize() {
  const detector = await ObjectDetector.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath: '/efficientdet_lite2.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE',
    categoryAllowlist: ['bird'],
    scoreThreshold: 0.28,
  });
  self.onmessage = ({ data: frame }: MessageEvent<ImageBitmap>) => {
    try {
      const birds: Detection[] = [];
      for (const detection of detector.detect(frame).detections) {
        const b = detection.boundingBox;
        const bird = detection.categories.find(c => c.categoryName === 'bird');
        if (!b || !bird) continue;
        birds.push({
          x: b.originX / frame.width, y: b.originY / frame.height,
          w: b.width / frame.width, h: b.height / frame.height, score: bird.score,
        });
      }
      self.postMessage({ birds });
    } catch {
      self.postMessage({ failed: true });
    } finally {
      frame.close();
    }
  };
  self.postMessage({ ready: true });
}

initialize().catch(error => {
  console.warn('Could not load on-device detection.', error);
  self.postMessage({ failed: true });
});
