import {
  Camera, CircleAlert, Focus, Hand, ImageOff, LoaderCircle,
  LockKeyhole, MapPin, ScanLine, ShieldCheck, Sun,
} from 'lucide-react';
import { elapsed, positionOf, type Sighting } from './flock';
import type { Source } from './scan';
import { type Screening, photoIssues, visibleSigns } from './screening';

export type BirdCheck =
  | { status: 'pending' }
  | { status: 'checking' }
  | { status: 'done'; result: Screening }
  | { status: 'error'; message: string };

export type BirdReport = Sighting & {
  check: BirdCheck;
};

export type InsightsState =
  | { phase: 'idle' }
  | { phase: 'scanning'; source: Source; seconds: number; visible: number; birds: Sighting[] }
  | { phase: 'empty'; message: string }
  | { phase: 'results'; birds: BirdReport[]; notice?: string };

function ScanTips() {
  return <>
    <h2>Flock scan tips</h2>
    <ul className="tips">
      <li>
        <span className="tip-icon light"><Sun /></span>
        <div><h3>Use good lighting</h3><p>Scan in natural daylight and avoid deep shadows across the pen.</p></div>
      </li>
      <li>
        <span className="tip-icon frame"><ScanLine /></span>
        <div><h3>Pan across the flock</h3><p>Move slowly at bird height so each chicken is seen from head to feet.</p></div>
      </li>
      <li>
        <span className="tip-icon steady"><Hand /></span>
        <div><h3>Locate every bird</h3><p>PentaRx snaps each bird it sees, checks visible signs and marks where to find it.</p></div>
      </li>
    </ul>
  </>;
}

function birdPriority(bird: BirdReport): number {
  const { check } = bird;
  if (check.status === 'done' && check.result.view === 'clear' && check.result.signs.length > 0) return 0;
  if (check.status === 'checking') return 1;
  if (check.status === 'error') return 2;
  if (check.status === 'done' && check.result.view !== 'clear') return 3;
  if (check.status === 'pending') return 4;
  return 5;
}

function ScanningPanel({
  source, seconds, visible, birds,
}: { source: Source; seconds: number; visible: number; birds: Sighting[] }) {
  const count = birds.length;
  return <div className="insight scan-live">
    <span className="result-icon">
      {count ? <ScanLine /> : <LoaderCircle className="spin" />}
    </span>
    <h2>
      {count
        ? `${count} ${count === 1 ? 'bird' : 'birds'} captured`
        : source === 'photo' ? 'Detecting birds in photo…' : 'Scanning for birds…'}
    </h2>
    <p>
      {source === 'photo'
        ? 'Finding every chicken visible in your photo so each bird can be checked.'
        : source === 'video'
          ? `Playing video (${elapsed(seconds)}) and automatically photographing each chicken spotted.`
          : visible > 0
            ? `${visible} ${visible === 1 ? 'bird' : 'birds'} in view (${elapsed(seconds)}). Pan slowly to the rest of the flock, then tap Finish & check.`
            : `Elapsed ${elapsed(seconds)}. Point the camera at your chickens and pan slowly so PentaRx can snap each bird it sees.`}
    </p>
    {count > 0 && <ul className="live-captures" aria-label="Captured birds so far">
      {birds.map(bird => (
        <li key={bird.id}>
          <img src={bird.photo} alt={`Bird #${bird.id}`} />
          <span>#{bird.id}{bird.box ? ` · ${positionOf(bird.box)}` : ''}</span>
        </li>
      ))}
    </ul>}
  </div>;
}

function ResultsPanel({
  birds, notice, selectedId, onSelect,
}: {
  birds: BirdReport[];
  notice?: string;
  selectedId?: number;
  onSelect?: (id: number, showLocator?: boolean) => void;
}) {
  const checking = birds.filter(b => b.check.status === 'checking');
  const finished = birds.filter(b => b.check.status === 'done' || b.check.status === 'error');
  const flagged = birds.filter(
    b => b.check.status === 'done' && b.check.result.view === 'clear' && b.check.result.signs.length > 0,
  );
  const clear = birds.filter(
    b => b.check.status === 'done' && b.check.result.view === 'clear' && b.check.result.signs.length === 0,
  );
  const unclear = birds.filter(b => b.check.status === 'done' && b.check.result.view !== 'clear');
  const failed = birds.filter(b => b.check.status === 'error');
  const pending = birds.filter(b => b.check.status === 'pending');

  const sorted = [...birds].sort((a, b) => birdPriority(a) - birdPriority(b) || a.id - b.id);
  const singleFallback = birds.length === 1 && !birds[0].box;
  const firstError = failed[0]?.check.status === 'error' ? failed[0].check.message : '';
  const singleNoChicken = birds.length === 1 &&
    birds[0].check.status === 'done' &&
    birds[0].check.result.view === 'no_chicken';

  let icon = <ShieldCheck />;
  let amber = false;
  let heading = 'No obvious warning signs';
  let summary = '';

  if (checking.length > 0) {
    icon = <LoaderCircle className="spin" />;
    heading = birds.length === 1
      ? 'Checking captured bird…'
      : `Checking flock (${finished.length} of ${birds.length})…`;
    summary = flagged.length > 0
      ? `${flagged.length} ${flagged.length === 1 ? 'bird shows' : 'birds show'} possible warning signs so far.`
      : 'Looking for visible warning signs in each chicken’s face, feathers and posture.';
  } else if (flagged.length > 0) {
    icon = <CircleAlert />;
    amber = true;
    heading = birds.length === 1
      ? 'Possible warning signs'
      : `${flagged.length} of ${birds.length} birds need attention`;
    const parts = [`${flagged.length} with warning signs`];
    if (clear.length) parts.push(`${clear.length} with no obvious signs`);
    if (unclear.length) parts.push(`${unclear.length} needing a closer view`);
    if (failed.length) parts.push(`${failed.length} unchecked`);
    summary = birds.length === 1
      ? 'The captured photo suggests this chicken may be unwell.'
      : `Summary: ${parts.join(', ')}. Tap any bird below to locate it in the pen.`;
  } else if (pending.length > 0 && finished.length === 0) {
    icon = <Camera />;
    heading = `${birds.length} ${birds.length === 1 ? 'bird' : 'birds'} captured`;
    summary = `Tap Check ${birds.length === 1 ? 'bird' : 'birds'} when online to screen for visible warning signs.`;
  } else if (failed.length > 0 && clear.length === 0 && unclear.length === 0) {
    icon = <CircleAlert />;
    amber = true;
    heading = 'Health check unavailable';
    summary = firstError || 'No health assessment could be completed.';
  } else if (clear.length > 0) {
    icon = <ShieldCheck />;
    heading = unclear.length === 0 && failed.length === 0
      ? 'No obvious warning signs'
      : `No obvious signs in ${clear.length} of ${birds.length} birds`;
    summary = unclear.length === 0 && failed.length === 0
      ? `The AI didn’t spot anything concerning across ${birds.length === 1 ? 'this chicken' : `all ${birds.length} captured chickens`}. A bird can still be ill without visible signs.`
      : `${clear.length} ${clear.length === 1 ? 'bird had' : 'birds had'} no obvious warning signs${unclear.length ? `, and ${unclear.length} needed a clearer view` : ''}${failed.length ? `, while ${failed.length} could not be checked` : ''}.`;
  } else {
    icon = singleNoChicken ? <ImageOff /> : <Focus />;
    amber = true;
    heading = singleNoChicken ? 'No chicken detected' : 'Closer view needed';
    summary = singleNoChicken
      ? photoIssues.no_chicken
      : `We couldn’t clearly assess visible signs from ${birds.length === 1 ? 'this capture' : 'these captures'}.`;
  }

  return <div className="results-panel">
    <div className="results-summary">
      <span className={'result-icon' + (amber ? ' amber' : '')}>{icon}</span>
      <div>
        <h2>{heading}</h2>
        <p>{summary}</p>
        {notice && <p className="scan-note">{notice}</p>}
      </div>
    </div>

    <ul className="bird-list" aria-label="Captured birds">
      {sorted.map(bird => {
        const selected = selectedId === bird.id;
        const { check } = bird;
        const signs = check.status === 'done' && check.result.view === 'clear' ? check.result.signs : [];
        const issue = check.status === 'done' && check.result.view !== 'clear'
          ? photoIssues[check.result.view] : undefined;

        let badge = 'Ready';
        let tone = 'neutral';
        if (check.status === 'checking') {
          badge = 'Checking…';
        } else if (check.status === 'error') {
          badge = 'Check failed';
          tone = 'amber';
        } else if (check.status === 'done') {
          if (signs.length > 0) {
            badge = signs.length === 1 ? '1 warning sign' : `${signs.length} warning signs`;
            tone = 'amber';
          } else if (check.result.view === 'clear') {
            badge = 'No obvious signs';
            tone = 'green';
          } else {
            badge = check.result.view === 'no_chicken' ? 'No chicken' : 'Unclear view';
            tone = 'amber';
          }
        }

        const label = singleFallback ? 'Captured frame' : `Bird #${bird.id}`;
        const location = bird.box ? `${positionOf(bird.box)} · ${elapsed(bird.seconds)}` : 'Full frame';

        return (
          <li key={bird.id} className={'bird-card' + (selected ? ' is-selected' : '') + (signs.length ? ' is-flagged' : '')}>
            <button
              type="button"
              className="bird-card-btn"
              aria-pressed={selected}
              onClick={() => onSelect?.(bird.id, true)}
            >
              <img className="bird-thumb" src={bird.photo} alt={`${label} close-up`} />
              <div className="bird-body">
                <div className="bird-head">
                  <strong>{label}</strong>
                  <span className={`bird-badge ${tone}`}>{badge}</span>
                </div>
                <div className="bird-locate">
                  <MapPin size={14} />
                  <span>{location}</span>
                  {bird.box && <span className="locate-link">{selected ? 'Shown in frame' : 'Locate bird'}</span>}
                </div>
                {signs.length > 0 ? (
                  <ul className="bird-signs">
                    {signs.map(sign => <li key={sign}>{visibleSigns[sign]}</li>)}
                  </ul>
                ) : (
                  <p className="bird-observation">
                    {check.status === 'checking' && 'Checking face, feathers and posture…'}
                    {check.status === 'pending' && 'Waiting to check visible signs.'}
                    {check.status === 'error' && check.message}
                    {check.status === 'done' && (issue ?? 'No obvious warning signs spotted in face, feathers or posture.')}
                  </p>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ul>

    {checking.length === 0 && flagged.length > 0 && (
      <div className="results-advice">
        <h3>What to do next</h3>
        <p>
          Use the highlighted pen frame to locate {flagged.length === 1 ? `Bird #${flagged[0].id}` : 'the flagged birds'},
          contact a poultry vet promptly and share the bird’s photo. Seek urgent help if a bird is struggling to breathe
          or you notice sudden deaths.
        </p>
      </div>
    )}
    {checking.length === 0 && flagged.length === 0 && clear.length > 0 && (
      <div className="results-advice">
        <h3>What to watch for</h3>
        <p>Check for changes in appetite, energy, walking or breathing. Contact a vet promptly if any bird seems unusual.</p>
      </div>
    )}
  </div>;
}

export function Insights({
  state,
  selectedId,
  onSelect,
}: {
  state: InsightsState;
  selectedId?: number;
  onSelect?: (id: number, showLocator?: boolean) => void;
}) {
  return <>
    {state.phase === 'idle' && <>
      <ScanTips />
      <div className="privacy">
        <LockKeyhole size={18} />
        <p>Bird detection runs on your device. Video is never uploaded—only captured bird photos are sent when checked.</p>
      </div>
    </>}
    {state.phase === 'scanning' && (
      <ScanningPanel
        source={state.source}
        seconds={state.seconds}
        visible={state.visible}
        birds={state.birds}
      />
    )}
    {state.phase === 'empty' && (
      <div className="insight">
        <span className="result-icon amber"><ImageOff /></span>
        <h2>No birds captured</h2>
        <p>{state.message}</p>
        <p>Try scanning closer at bird height in good daylight, or upload a clear video or photo.</p>
      </div>
    )}
    {state.phase === 'results' && (
      <ResultsPanel
        birds={state.birds}
        notice={state.notice}
        selectedId={selectedId}
        onSelect={onSelect}
      />
    )}
  </>;
}
