import { useEffect, useRef, useState } from 'react';
import { CircleHelp, Download, Share, X } from 'lucide-react';

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

export function Header() {
  const [install, setInstall] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(() =>
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const [page, setPage] = useState<'help' | 'install'>('help');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    }
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  function show(target: typeof page) {
    setPage(target);
    dialog.current?.showModal();
  }

  async function onInstall() {
    if (!install) return show('install');
    setInstall(undefined);
    try {
      await install.prompt();
    } catch {
      show('install');
    }
  }

  return (
    <header>
      <div className="shell header-inner">
        <div className="brand"><img src="/hen.svg" width="41" height="41" alt="" />PentaRx</div>
        <div className="header-actions">
          <button className="help-btn" onClick={() => show('help')} aria-label="How it works">
            <CircleHelp size={19} /><span>How it works</span>
          </button>
          {!installed && <button className="install-btn" onClick={onInstall}>
            <Download size={18} /><span>Install<span className="wide-only"> app</span></span>
          </button>}
        </div>
      </div>
      <dialog ref={dialog} aria-labelledby="modal-title" onClick={e => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}>
        <div className="modal-body">
          <button className="close" aria-label="Close" onClick={() => dialog.current?.close()}><X /></button>
          {page === 'help' ? <>
            <h2 id="modal-title">How it works</h2>
            <ol>
              <li>Tap <strong>Scan flock</strong> and pan slowly across your birds, or upload a flock video or photo.</li>
              <li>PentaRx detects chickens on your device, automatically captures the clearest photo of each bird it sees, and records where it stood in the pen.</li>
              <li>When you finish scanning, PentaRx checks each bird for visible warning signs and highlights the bird’s location and close-up photo so you can find it quickly.</li>
            </ol>
            <p>Live video stays on your device—only the captured bird photos are sent when checked. Visual checks can miss illness. If any bird seems sick, contact a poultry vet promptly.</p>
          </> : <>
            <h2 id="modal-title">Install PentaRx</h2>
            <h3>iPhone or iPad</h3>
            <p>Open this page in Safari. Tap <Share size={17} /> Share, then <strong>Add to Home Screen</strong> and <strong>Add</strong>.</p>
            <h3>Android or desktop</h3>
            <p>Open the menu in Chrome or Edge and choose <strong>Install app</strong> or <strong>Add to Home screen</strong> if available.</p>
            <p>The camera can work offline after installation. Photo checks need an internet connection.</p>
          </>}
        </div>
      </dialog>
    </header>
  );
}
