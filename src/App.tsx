import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import {
  Camera, CameraOff, Check, Crosshair, ImagePlus, Info, LoaderCircle,
  RefreshCw, RotateCcw, ScanLine, Stethoscope, SwitchCamera, Video, WifiOff, X, ZoomIn,
} from 'lucide-react';
import {
  cameraHelp, cameraLabels, isVideoFile, makePhoto, openFile, openVideoFile, useCamera,
} from './camera';
import { elapsed, positionOf, type Marker, type Sighting } from './flock';
import { Header } from './Header';
import { Insights, type BirdCheck, type BirdReport, type InsightsState } from './Insights';
import { scan, type Source } from './scan';
import { isScreening } from './screening';

async function requestBirdCheck(image: string, parentSignal: AbortSignal): Promise<BirdCheck> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  parentSignal.addEventListener('abort', onAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), 40_000);
  try {
    const response = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image }),
      signal: controller.signal,
    });
    const data: unknown = await response.json().catch(() => null);
    if (response.ok && isScreening(data)) {
      return { status: 'done', result: data };
    }
    const message = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
      ? data.error
      : 'The check service didn’t return a usable result. Try again later.';
    return { status: 'error', message };
  } catch {
    if (parentSignal.aborted) return { status: 'pending' };
    return {
      status: 'error',
      message: controller.signal.aborted
        ? 'The request took too long. Try again.'
        : 'Check your internet connection and try again.',
    };
  } finally {
    window.clearTimeout(timer);
    parentSignal.removeEventListener('abort', onAbort);
  }
}

export function App() {
  const [mode, setMode] = useState<'idle' | 'scanning' | 'empty' | 'results'>('idle');
  const [scanSource, setScanSource] = useState<Source>('camera');
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState('');
  const [scanNotice, setScanNotice] = useState('');
  const [emptyMessage, setEmptyMessage] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  const [markers, setMarkers] = useState<Marker[]>([]);
  const [sightings, setSightings] = useState<Sighting[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [ratio, setRatio] = useState(16 / 9);
  const [photoPreview, setPhotoPreview] = useState<string>();

  const [birds, setBirds] = useState<BirdReport[]>([]);
  const [selectedId, setSelectedId] = useState<number>();
  const [viewMode, setViewMode] = useState<'scene' | 'photo'>('scene');

  const file = useRef<HTMLInputElement>(null);
  const native = useRef<HTMLInputElement>(null);
  const clipVideo = useRef<HTMLVideoElement>(null);
  const cameraBox = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);
  const stopScan = useRef<() => void>();
  const latestSightings = useRef<Sighting[]>([]);
  const clipUrl = useRef<string>();
  const request = useRef<AbortController>();
  const userPickedBird = useRef(false);

  const cameraActive = (mode === 'idle' || (mode === 'scanning' && scanSource === 'camera')) && !reading;
  const camera = useCamera(cameraActive);
  const live = camera.status === 'live' && cameraActive;
  const starting = camera.status === 'starting' && cameraActive;
  const help = mode === 'idle' && !reading && cameraHelp[camera.status];

  const checkingCount = birds.filter(b => b.check.status === 'checking').length;
  const checkedCount = birds.filter(b => b.check.status === 'done' || b.check.status === 'error').length;
  const retryableCount = birds.filter(b => b.check.status === 'pending' || b.check.status === 'error').length;
  const failedCount = birds.filter(b => b.check.status === 'error').length;
  const selectedBird = birds.find(b => b.id === selectedId) ?? birds[0];

  function releaseClip() {
    if (clipVideo.current) {
      clipVideo.current.pause();
      clipVideo.current.removeAttribute('src');
      clipVideo.current.load();
    }
    if (clipUrl.current) {
      URL.revokeObjectURL(clipUrl.current);
      clipUrl.current = undefined;
    }
  }

  function haltScan() {
    stopScan.current?.();
    stopScan.current = undefined;
  }

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      haltScan();
      request.current?.abort();
      releaseClip();
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  async function runChecks(targetList: BirdReport[]) {
    const todo = targetList.filter(b => b.check.status === 'pending' || b.check.status === 'error');
    if (!todo.length || !navigator.onLine) return;

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const ids = new Set(todo.map(b => b.id));

    setBirds(prev => prev.map(b => (ids.has(b.id) ? { ...b, check: { status: 'checking' } } : b)));

    let cursor = 0;
    let firstFlaggedAssigned = false;

    async function worker() {
      while (cursor < todo.length && !controller.signal.aborted) {
        const current = todo[cursor++];
        const outcome = await requestBirdCheck(current.photo, controller.signal);
        if (request.current !== controller) return;

        setBirds(prev => prev.map(b => (b.id === current.id ? { ...b, check: outcome } : b)));

        if (
          !firstFlaggedAssigned &&
          !userPickedBird.current &&
          outcome.status === 'done' &&
          outcome.result.view === 'clear' &&
          outcome.result.signs.length > 0
        ) {
          firstFlaggedAssigned = true;
          setSelectedId(current.id);
          setViewMode(current.box ? 'scene' : 'photo');
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(3, todo.length) }, () => worker()));
    if (request.current === controller) {
      request.current = undefined;
      panel.current?.focus({ preventScroll: true });
    }
  }

  function completeScan(captured: Sighting[], message = '') {
    haltScan();
    releaseClip();
    setPhotoPreview(undefined);
    setMarkers([]);

    if (!captured.length) {
      setMode('empty');
      setEmptyMessage(message || 'No chickens were detected during this scan.');
      return;
    }

    const initial: BirdReport[] = captured.map(item => ({
      ...item,
      check: { status: 'pending' },
    }));
    userPickedBird.current = false;
    setBirds(initial);
    setSelectedId(initial[0].id);
    setViewMode(initial[0].box ? 'scene' : 'photo');
    setScanNotice(message);
    setMode('results');

    if (navigator.onLine) {
      void runChecks(initial);
    }
  }

  function beginScan(media: HTMLVideoElement | HTMLImageElement, source: Source, fallbackPhoto?: string) {
    haltScan();
    request.current?.abort();
    request.current = undefined;
    latestSightings.current = [];
    setSightings([]);
    setMarkers([]);
    setSeconds(0);
    setNotice('');
    setScanNotice('');
    setShowHelp(false);
    setScanSource(source);
    setMode('scanning');

    stopScan.current = scan(media, source, {
      onFrame: frame => {
        latestSightings.current = frame.photos;
        setSightings(frame.photos);
        setMarkers(frame.markers);
        if (frame.ratio > 0) setRatio(frame.ratio);
        setSeconds(frame.seconds);
      },
      onFinish: (photos, message) => {
        stopScan.current = undefined;
        if (!photos.length && fallbackPhoto) {
          completeScan([{ id: 1, seconds: 0, photo: fallbackPhoto, scene: fallbackPhoto }], message);
        } else {
          completeScan(photos, message);
        }
      },
      onError: message => {
        stopScan.current = undefined;
        if (fallbackPhoto) {
          completeScan([{ id: 1, seconds: 0, photo: fallbackPhoto, scene: fallbackPhoto }]);
        } else {
          releaseClip();
          setMode('empty');
          setEmptyMessage(message);
        }
      },
    });
  }

  function usePrimaryCameraAction() {
    setNotice('');
    if (live && camera.video.current) {
      const { videoWidth, videoHeight } = camera.video.current;
      if (videoWidth && videoHeight) setRatio(videoWidth / videoHeight);
      beginScan(camera.video.current, 'camera');
    } else if (camera.status === 'native') {
      native.current?.click();
    } else {
      setShowHelp(true);
      camera.start();
    }
  }

  function finishOrCaptureLive() {
    if (latestSightings.current.length > 0) {
      completeScan(latestSightings.current);
      return;
    }
    if (scanSource === 'camera' && camera.video.current) {
      try {
        const frame = makePhoto(camera.video.current);
        completeScan([{ id: 1, seconds, photo: frame, scene: frame }]);
      } catch {
        setNotice('Couldn’t capture that frame. Hold steady and try again.');
      }
    }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!selected) return;

    haltScan();
    request.current?.abort();
    request.current = undefined;
    releaseClip();
    setNotice('');
    setShowHelp(false);
    setReading(true);

    try {
      if (isVideoFile(selected)) {
        const url = openVideoFile(selected);
        clipUrl.current = url;
        const videoEl = clipVideo.current;
        if (!videoEl) throw new Error('Video player unavailable.');

        await new Promise<void>((resolve, reject) => {
          const onLoaded = () => {
            cleanup();
            resolve();
          };
          const onError = () => {
            cleanup();
            reject(new Error('This video could not be opened. Try an MP4 or WebM clip.'));
          };
          const cleanup = () => {
            videoEl.removeEventListener('loadeddata', onLoaded);
            videoEl.removeEventListener('error', onError);
          };
          videoEl.addEventListener('loadeddata', onLoaded);
          videoEl.addEventListener('error', onError);
          videoEl.src = url;
          videoEl.load();
        });

        if (videoEl.videoWidth && videoEl.videoHeight) {
          setRatio(videoEl.videoWidth / videoEl.videoHeight);
        }
        setReading(false);
        beginScan(videoEl, 'video');
      } else {
        const normalized = await openFile(selected);
        const image = new Image();
        image.src = normalized;
        await image.decode();
        if (image.naturalWidth && image.naturalHeight) {
          setRatio(image.naturalWidth / image.naturalHeight);
        }
        setPhotoPreview(normalized);
        setReading(false);
        beginScan(image, 'photo', normalized);
      }
    } catch (error) {
      releaseClip();
      setReading(false);
      setMode('idle');
      setNotice(error instanceof Error ? error.message : 'Choose another video or photo.');
    }
  }

  function cancelScanning() {
    haltScan();
    releaseClip();
    setPhotoPreview(undefined);
    setMarkers([]);
    setSightings([]);
    latestSightings.current = [];
    setMode('idle');
    camera.start();
  }

  function cancelChecks() {
    request.current?.abort();
    request.current = undefined;
    setBirds(prev => prev.map(b => (b.check.status === 'checking' ? { ...b, check: { status: 'pending' } } : b)));
  }

  function startOver() {
    haltScan();
    request.current?.abort();
    request.current = undefined;
    releaseClip();
    setPhotoPreview(undefined);
    setMarkers([]);
    setSightings([]);
    latestSightings.current = [];
    setBirds([]);
    setSelectedId(undefined);
    setNotice('');
    setScanNotice('');
    setEmptyMessage('');
    setMode('idle');
    camera.start();
  }

  function selectBird(id: number, focusLocator = false) {
    userPickedBird.current = true;
    setSelectedId(id);
    const target = birds.find(b => b.id === id);
    if (focusLocator && target?.box) {
      setViewMode('scene');
      if (window.innerWidth <= 840) {
        cameraBox.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  const insightsState: InsightsState =
    mode === 'scanning'
      ? { phase: 'scanning', source: scanSource, seconds, visible: markers.length, birds: sightings }
      : mode === 'empty'
        ? { phase: 'empty', message: emptyMessage }
        : mode === 'results'
          ? { phase: 'results', birds, notice: scanNotice }
          : { phase: 'idle' };

  const showingClip = mode === 'scanning' && scanSource === 'video';
  const showingPhotoScan = mode === 'scanning' && scanSource === 'photo' && !!photoPreview;
  const showingResults = mode === 'results' && !!selectedBird;
  const hasMedia = live || showingClip || showingPhotoScan || showingResults;
  const showingLocator = showingResults && viewMode === 'scene' && !!selectedBird.box;
  const peersInScene = showingLocator
    ? birds.filter(b => b.id !== selectedBird.id && b.box && b.scene === selectedBird.scene)
    : [];

  const uploadButton = (
    <button className="secondary" onClick={() => file.current?.click()} disabled={reading}>
      <ImagePlus /> Upload video / photo
    </button>
  );

  const stageStyle = { '--ratio': String(ratio || 16 / 9) } as CSSProperties;

  return <>
    <Header />
    <main className="shell">
      <div className="intro">
        <h1>Flock video health scan</h1>
        <p>Scan your flock like a video—PentaRx captures each bird it sees, reports visible warning signs and shows where to locate every chicken.</p>
      </div>
      {!online && <div className="offline" role="status">
        <WifiOff size={19} /> You’re offline. You can still scan and capture birds. Reconnect to check them.
      </div>}
      <div className="workspace">
        <div className="camera-column">
          <section
            ref={cameraBox}
            className={'camera' + (hasMedia ? ' has-media' : '') + (birds.length > 1 && showingResults ? ' has-strip' : '')}
            aria-label="Flock scanner and bird locator"
          >
            <input type="file" accept="video/*,image/*" ref={file} hidden onChange={chooseFile} />
            <input type="file" accept="video/*" capture="environment" ref={native} hidden onChange={chooseFile} />

            <div className="display">
              {!hasMedia && (
                <img
                  className="guide"
                  src="/framing.webp"
                  alt="Framing guide illustration of a chicken in a farm clearing"
                />
              )}
              <video
                autoPlay
                muted
                playsInline
                ref={camera.video}
                aria-hidden={!(live && (mode === 'idle' || (mode === 'scanning' && scanSource === 'camera')))}
                aria-label="Live camera preview"
              />
              <video
                className="clip-video"
                muted
                playsInline
                ref={clipVideo}
                aria-hidden={!showingClip}
                aria-label="Uploaded flock video"
              />
              {showingPhotoScan && (
                <img className="captured" src={photoPreview} alt="Photo being scanned for chickens" />
              )}

              {mode === 'scanning' && markers.length > 0 && (
                <div className="stage-frame" style={stageStyle} aria-hidden="true">
                  {markers.map(marker => (
                    <div
                      key={marker.id}
                      className="detect-box"
                      style={{
                        left: `${marker.box.x * 100}%`,
                        top: `${marker.box.y * 100}%`,
                        width: `${marker.box.w * 100}%`,
                        height: `${marker.box.h * 100}%`,
                      }}
                    >
                      <span>Bird #{marker.id}</span>
                    </div>
                  ))}
                </div>
              )}

              {showingResults && selectedBird && (
                showingLocator && selectedBird.box ? (
                  <>
                    <img
                      className="captured"
                      src={selectedBird.scene}
                      alt={`Pen view showing where to locate Bird #${selectedBird.id}`}
                      onLoad={e => {
                        const { naturalWidth, naturalHeight } = e.currentTarget;
                        if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
                      }}
                    />
                    <div className="stage-frame" style={stageStyle}>
                      {peersInScene.map(peer => peer.box && (
                        <button
                          key={peer.id}
                          type="button"
                          className="peer-box"
                          title={`Select Bird #${peer.id}`}
                          onClick={() => selectBird(peer.id)}
                          style={{
                            left: `${peer.box.x * 100}%`,
                            top: `${peer.box.y * 100}%`,
                            width: `${peer.box.w * 100}%`,
                            height: `${peer.box.h * 100}%`,
                          }}
                        >
                          <span>#{peer.id}</span>
                        </button>
                      ))}
                      <div
                        className="locator-box"
                        style={{
                          left: `${selectedBird.box.x * 100}%`,
                          top: `${selectedBird.box.y * 100}%`,
                          width: `${selectedBird.box.w * 100}%`,
                          height: `${selectedBird.box.h * 100}%`,
                        }}
                      >
                        <span className="locator-tag">
                          Bird #{selectedBird.id} · {positionOf(selectedBird.box)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="pip-closeup"
                      onClick={() => setViewMode('photo')}
                      title={`View close-up of Bird #${selectedBird.id}`}
                    >
                      <img src={selectedBird.photo} alt={`Close-up of Bird #${selectedBird.id}`} />
                      <span><ZoomIn size={13} /> Close-up</span>
                    </button>
                  </>
                ) : (
                  <img
                    className="captured"
                    src={selectedBird.photo}
                    alt={`Close-up photo of Bird #${selectedBird.id}`}
                  />
                )
              )}

              {mode === 'idle' && <div className="viewfinder" aria-hidden="true"><i /><i /><i /><i /></div>}
            </div>

            <div className="camera-toolbar">
              {help ? (
                <button
                  className="camera-status"
                  aria-expanded={showHelp}
                  onClick={() => setShowHelp(value => !value)}
                >
                  <CameraOff />{cameraLabels[camera.status]}<Info />
                </button>
              ) : (
                <div className="camera-status" role="status">
                  {mode === 'scanning' ? (
                    <>
                      <span className="live-dot pulse" />
                      {scanSource === 'photo'
                        ? 'Detecting birds…'
                        : `Scanning · ${elapsed(seconds)} · ${sightings.length} ${sightings.length === 1 ? 'bird' : 'birds'}`}
                    </>
                  ) : showingResults && selectedBird ? (
                    <>
                      <Check />
                      {birds.length === 1 && !selectedBird.box
                        ? 'Frame captured'
                        : `Bird #${selectedBird.id} of ${birds.length}${selectedBird.box ? ` · ${positionOf(selectedBird.box)}` : ''}`}
                    </>
                  ) : mode === 'empty' ? (
                    <><CameraOff />No birds detected</>
                  ) : live ? (
                    <><span className="live-dot" />Live camera ready</>
                  ) : starting || reading ? (
                    <><LoaderCircle className="spin" />{reading ? 'Opening media' : 'Starting camera'}</>
                  ) : (
                    <><CameraOff />{cameraLabels[camera.status]}</>
                  )}
                </div>
              )}

              {mode === 'idle' && (live || starting) && !reading && (
                <div className="camera-tools">
                  {live && camera.canFlip && (
                    <button aria-label="Switch camera" title="Switch camera" onClick={camera.flip}>
                      <SwitchCamera />
                    </button>
                  )}
                  <button aria-label="Turn off camera" title="Turn off camera" onClick={camera.pause}>
                    <X />
                  </button>
                </div>
              )}

              {showingResults && selectedBird?.box && (
                <div className="view-toggle" role="group" aria-label="Bird view mode">
                  <button
                    type="button"
                    className={viewMode === 'scene' ? 'active' : ''}
                    onClick={() => setViewMode('scene')}
                  >
                    <Crosshair size={15} /> Locate in pen
                  </button>
                  <button
                    type="button"
                    className={viewMode === 'photo' ? 'active' : ''}
                    onClick={() => setViewMode('photo')}
                  >
                    <ZoomIn size={15} /> Close-up
                  </button>
                </div>
              )}
            </div>

            {showingResults && birds.length > 1 && (
              <div className="bird-strip" role="tablist" aria-label="Captured birds">
                {birds.map(bird => {
                  const hasWarning = bird.check.status === 'done' &&
                    bird.check.result.view === 'clear' &&
                    bird.check.result.signs.length > 0;
                  const isClear = bird.check.status === 'done' &&
                    bird.check.result.view === 'clear' &&
                    bird.check.result.signs.length === 0;
                  return (
                    <button
                      key={bird.id}
                      type="button"
                      role="tab"
                      aria-selected={bird.id === selectedBird?.id}
                      className={
                        'strip-item' +
                        (bird.id === selectedBird?.id ? ' active' : '') +
                        (hasWarning ? ' flagged' : isClear ? ' clear' : '')
                      }
                      onClick={() => selectBird(bird.id)}
                    >
                      <img src={bird.photo} alt={`Bird #${bird.id}`} />
                      <span>#{bird.id}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="controls">
              {mode === 'idle' ? (
                <>
                  <button className="primary" disabled={starting || reading} onClick={usePrimaryCameraAction}>
                    {live ? <><Video /> Scan flock</> : camera.status === 'native' ? <><Video /> Record flock</> : <><Camera /> Open camera</>}
                  </button>
                  {uploadButton}
                </>
              ) : mode === 'scanning' ? (
                <>
                  {scanSource !== 'photo' && (
                    <button
                      className="primary"
                      disabled={scanSource === 'video' && sightings.length === 0}
                      onClick={finishOrCaptureLive}
                    >
                      {sightings.length > 0 ? (
                        <><ScanLine /> Finish & check ({sightings.length})</>
                      ) : scanSource === 'camera' ? (
                        <><Camera /> Capture frame</>
                      ) : (
                        <><LoaderCircle className="spin" /> Scanning video…</>
                      )}
                    </button>
                  )}
                  <button className="secondary" onClick={cancelScanning}>
                    <X /> Cancel
                  </button>
                </>
              ) : mode === 'empty' ? (
                <>
                  <button className="primary" onClick={startOver} disabled={reading}>
                    <Video /> Scan again
                  </button>
                  {uploadButton}
                </>
              ) : checkingCount > 0 ? (
                <>
                  <button className="primary" disabled>
                    <LoaderCircle className="spin" /> Checking {checkedCount}/{birds.length}…
                  </button>
                  <button className="secondary" onClick={cancelChecks}>
                    <X /> Cancel
                  </button>
                </>
              ) : retryableCount > 0 ? (
                <>
                  <button className="primary" onClick={() => void runChecks(birds)} disabled={!online}>
                    {failedCount > 0
                      ? <><RefreshCw /> Retry check ({retryableCount})</>
                      : <><ScanLine /> Check {birds.length === 1 ? 'bird' : `${birds.length} birds`}</>}
                  </button>
                  <button className="secondary" onClick={startOver}>
                    <RotateCcw /> New scan
                  </button>
                </>
              ) : (
                <>
                  <button className="primary" onClick={startOver} disabled={reading}>
                    <Video /> New scan
                  </button>
                  {uploadButton}
                </>
              )}
            </div>
          </section>
          {(notice || (showHelp && help)) && <p className="notice" role="alert">{notice || help}</p>}
        </div>

        <aside
          ref={panel}
          tabIndex={-1}
          aria-live="polite"
          aria-label={mode === 'results' ? 'Flock check results' : 'Flock scan guide'}
        >
          <Insights state={insightsState} selectedId={selectedBird?.id} onSelect={selectBird} />
        </aside>
      </div>
      <p className="disclaimer">
        <Stethoscope size={19} />
        <span>AI can miss signs of illness. If any chicken seems unwell, contact a poultry vet.</span>
      </p>
    </main>
  </>;
}
