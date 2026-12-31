import { useEffect, useRef, useState } from 'react';
import { PersistencePanel } from './PersistencePanel';

type InstallPrompt = Event & { prompt(): Promise<unknown> };
type WorkerState = 'preparing' | 'ready' | 'unavailable' | 'development';
const statusText: Record<WorkerState, string> = {
  preparing: 'Offline-Start wird vorbereitet …',
  ready: 'Offline-Start bereit',
  unavailable: 'Offline-Start nicht verfügbar',
  development: 'Entwicklungsmodus – Offline-Cache deaktiviert',
};

export function App() {
  const [online, setOnline] = useState(navigator.onLine);
  const [workerState, setWorkerState] = useState<WorkerState>(import.meta.env.PROD ? 'preparing' : 'development');
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reloadNeeded, setReloadNeeded] = useState(false);
  const requested = useRef(false);
  const hadController = useRef(Boolean(navigator.serviceWorker?.controller));
  const activationTimeout = useRef<number | undefined>(undefined);

  useEffect(() => {
    const network = () => setOnline(navigator.onLine);
    const install = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPrompt); };
    const installed = () => setInstallPrompt(null);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    window.addEventListener('beforeinstallprompt', install);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      window.removeEventListener('beforeinstallprompt', install);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!window.isSecureContext || !('serviceWorker' in navigator)) {
      setWorkerState('unavailable');
      return;
    }
    let disposed = false;
    let reg: ServiceWorkerRegistration | undefined;
    const watched = new Map<ServiceWorker, () => void>();
    let cacheCheck = 0;
    const check = () => {
      if (disposed) return;
      setUpdateReady(Boolean(reg?.waiting && navigator.serviceWorker.controller));
      const controller = navigator.serviceWorker.controller;
      if (!controller) return;
      const attempt = ++cacheCheck;
      const channel = new MessageChannel();
      const finish = (ready: boolean) => {
        window.clearTimeout(timeout);
        channel.port1.close();
        if (!disposed && attempt === cacheCheck) setWorkerState(ready ? 'ready' : 'unavailable');
      };
      const timeout = window.setTimeout(() => finish(false), 5000);
      channel.port1.onmessage = (event: MessageEvent) => finish(event.data?.ready === true);
      controller.postMessage({ type: 'STUDY_HUB_CHECK_CACHE' }, [channel.port2]);
    };
    const watch = () => {
      const worker = reg?.installing;
      if (!worker || watched.has(worker)) return;
      const changed = () => {
        check();
        if (worker.state === 'redundant') {
          if (!navigator.serviceWorker.controller) setWorkerState('unavailable');
          else setNotice('Update konnte nicht installiert werden. Der bisherige Stand bleibt aktiv.');
        }
      };
      watched.set(worker, changed);
      worker.addEventListener('statechange', changed);
      changed();
    };
    const controllerChanged = () => {
      check();
      if (hadController.current) {
        window.clearTimeout(activationTimeout.current);
        if (requested.current) { window.location.reload(); return; }
        setReloadNeeded(true);
      }
      hadController.current = true;
    };
    const message = (event: MessageEvent) => {
      if (!requested.current || event.data?.type !== 'STUDY_HUB_UPDATE_BLOCKED') return;
      window.clearTimeout(activationTimeout.current);
      requested.current = false;
      setBusy(false);
      setNotice('Update nicht übernommen. Bitte schließe weitere Study-Hub-Fenster und versuche es erneut.');
      check();
    };
    navigator.serviceWorker.addEventListener('controllerchange', controllerChanged);
    navigator.serviceWorker.addEventListener('message', message);
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((value) => {
      if (disposed) return;
      reg = value;
      setRegistration(value);
      reg.addEventListener('updatefound', watch);
      watch();
      check();
    }).catch(() => {
      if (!disposed && !navigator.serviceWorker.controller) setWorkerState('unavailable');
    });
    return () => {
      disposed = true;
      reg?.removeEventListener('updatefound', watch);
      for (const [worker, handler] of watched) worker.removeEventListener('statechange', handler);
      navigator.serviceWorker.removeEventListener('controllerchange', controllerChanged);
      navigator.serviceWorker.removeEventListener('message', message);
      window.clearTimeout(activationTimeout.current);
    };
  }, []);

  async function checkForUpdates() {
    if (!registration || busy) return;
    setBusy(true);
    setNotice('');
    try {
      await registration.update();
      setNotice('Update-Prüfung abgeschlossen. Ein bereitstehendes Update wird angezeigt.');
    } catch { setNotice('Update-Prüfung nicht möglich. Der vorhandene Stand bleibt unverändert.'); }
    finally { setBusy(false); }
  }

  function applyUpdate() {
    const waiting = registration?.waiting;
    if (!waiting || busy) return;
    requested.current = true;
    setBusy(true);
    setNotice('Update wird übernommen …');
    waiting.postMessage({ type: 'STUDY_HUB_ACTIVATE_UPDATE' });
    activationTimeout.current = window.setTimeout(() => {
      requested.current = false;
      setBusy(false);
      setNotice('Update konnte nicht bestätigt werden. Bitte erneut prüfen.');
    }, 10000);
  }

  async function installApp() {
    if (!installPrompt) return;
    try { await installPrompt.prompt(); }
    catch { setNotice('Bitte nutze die Installationsfunktion deines Browsers.'); }
    finally { setInstallPrompt(null); }
  }

  return (
    <main className="shell">
      <header className="brand"><img src="/icons/icon-192.png" width="56" height="56" alt="" /><div><h1>Study Hub</h1><p>Technische Vorschau</p></div></header>
      <section className="panel" aria-labelledby="status-heading">
        <h2 id="status-heading">Anwendungsstatus</h2>
        <dl><div><dt>Verbindung</dt><dd data-testid="network-status">{online ? 'Online' : 'Offline'}</dd></div>
          <div><dt>Lokaler App-Cache</dt><dd role="status" data-testid="worker-status">{statusText[workerState]}</dd></div></dl>
        <p>Nach der ersten erfolgreichen Bereitstellung kann dieses Grundgerüst ohne Internet gestartet werden. Bildungsdaten können noch nicht erfasst werden.</p>
        {workerState === 'unavailable' && <p>Offline-Funktionen benötigen einen unterstützten Browser und eine sichere Verbindung (HTTPS oder lokale Entwicklung).</p>}
      </section>
      <section className="panel" aria-labelledby="install-heading"><h2 id="install-heading">Installation und Updates</h2>
        <p>Installiere Study Hub über das Browser-Menü oder auf iOS über „Zum Home-Bildschirm“, sofern verfügbar.</p>
        <div className="actions">
          {installPrompt && <button onClick={installApp}>App installieren</button>}
          {registration && <button disabled={!online || busy} onClick={checkForUpdates}>Nach Updates suchen</button>}
        </div>
        {updateReady && <div className="update" role="status"><p>Ein Update ist verfügbar. Der bisherige Stand bleibt bis zur Übernahme aktiv.</p><button disabled={busy} onClick={applyUpdate}>Update übernehmen</button></div>}
        {reloadNeeded && <div className="update"><p>Eine neue Version wurde aktiviert. Bitte lade die Anwendung neu.</p><button onClick={() => window.location.reload()}>Neu laden</button></div>}
        {notice && <p role="status">{notice}</p>}
      </section>
      <PersistencePanel />
      <footer>Lokaler Einzelbenutzer-MVP · Keine Synchronisierung · Keine Anmeldung{import.meta.env.PROD && <> · <a href="/THIRD_PARTY_NOTICES.txt">Drittanbieter-Lizenzen</a></>}</footer>
    </main>
  );
}
