import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { DEMO_ID, MODULES } from '../../../packages/module-shell/src/registry';
import { readModuleState, readOptionalDemo, setModuleEnabled } from '../../../packages/module-shell/src/settings';
import type { DemoData, ModuleRecords, ModuleState } from '../../../packages/module-shell/src/settings';
import type { LocalPersistence } from '../../../packages/local-persistence/src/persistence';
import { persistenceMessage } from '../../../packages/local-persistence/src/persistence';

type Database = LocalPersistence<ModuleRecords>;
type View = { db: Database; state: ModuleState; coreFailureVersion: number };
const channelName = 'study-hub-synthetic-module-settings-v1';
export function ModulePanel({ db, coreBusy, coreFailure, coreFailureVersion }: { db: Database | null; coreBusy: boolean; coreFailure: RefObject<number>; coreFailureVersion: number }) {
  const [view, setView] = useState<View | null>(null);
  const [data, setData] = useState<{ db: Database; value: DemoData } | null>(null);
  const [notice, setNotice] = useState('Testdatenbank öffnen, um Module zu konfigurieren.');
  const [busy, setBusy] = useState(false);
  const operation = useRef<object | null>(null);
  const epoch = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const lastCoreFailure = useRef(coreFailureVersion);
  const checkedCoreFailure = useRef(0);
  const current = view?.db === db && view.coreFailureVersion === coreFailureVersion ? view.state : null;
  const visible = current?.enabled === true && !coreBusy;

  function invalidate(message: string) {
    epoch.current++;
    setView(null); setData(null); setNotice(message);
  }
  async function perform(local: Database, action: 'refresh' | 'toggle' | 'read', previous?: ModuleState) {
    if (operation.current || coreFailure.current !== coreFailureVersion) return;
    if (action !== 'refresh' && (!current || coreBusy || (action === 'read' && !current.enabled))) return;
    const token = {}; operation.current = token;
    const generation = epoch.current;
    setBusy(true); setData(null);
    const valid = () => operation.current === token && epoch.current === generation && coreFailure.current === coreFailureVersion;
    try {
      if (action === 'read') {
        const value = await readOptionalDemo(local);
        if (valid()) { setData({ db: local, value }); setNotice('Synthetischer Bestand geladen.'); }
      } else {
        const state = action === 'toggle' && previous
          ? await setModuleEnabled(local, DEMO_ID, !previous.enabled, previous.flag)
          : await readModuleState(local);
        if (action === 'toggle') {
          // A notification only prompts re-reading storage; it never conveys flags or data.
          try { channel.current?.postMessage('changed'); } catch { /* commit already succeeded */ }
        }
        if (valid()) {
          if (action === 'refresh') checkedCoreFailure.current = coreFailureVersion;
          setView({ db: local, state, coreFailureVersion });
          setNotice(action === 'toggle' ? 'Moduleinstellung gespeichert.' : 'Moduleinstellung geprüft.');
        }
      }
    } catch (error) {
      if (valid()) invalidate(persistenceMessage(error) + ' Modulstatus erneut prüfen.');
    } finally {
      if (operation.current === token) { operation.current = null; setBusy(false); }
    }
  }
  useLayoutEffect(() => {
    if (lastCoreFailure.current !== coreFailureVersion) {
      lastCoreFailure.current = coreFailureVersion;
      invalidate('Speicherfehler im Systemkern. Modulstatus erneut prüfen.');
    }
  }, [coreFailureVersion]);
  useEffect(() => {
    let broadcast: BroadcastChannel | null = null;
    try {
      broadcast = typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName) : null;
      if (broadcast) broadcast.onmessage = event => {
        if (event.data === 'changed') invalidate('Moduleinstellung in anderem Tab geändert. Bitte erneut prüfen.');
      };
    } catch { /* explicit refresh and optimistic revision checks still apply */ }
    channel.current = broadcast;
    const visibility = () => {
      if (document.visibilityState === 'visible' && db) invalidate('Modulstatus nach Tabwechsel erneut prüfen.');
    };
    document.addEventListener('visibilitychange', visibility);
    const needsExplicitCheck = checkedCoreFailure.current !== coreFailureVersion;
    invalidate(db ? (needsExplicitCheck ? 'Speicherfehler im Systemkern. Modulstatus erneut prüfen.' : 'Modulstatus wird geprüft …') : 'Testdatenbank öffnen, um Module zu konfigurieren.');
    operation.current = null; setBusy(false);
    if (db && !needsExplicitCheck) void perform(db, 'refresh');
    return () => {
      epoch.current++; operation.current = null;
      document.removeEventListener('visibilitychange', visibility);
      broadcast?.close();
      if (channel.current === broadcast) channel.current = null;
    };
  }, [db]);

  return <section aria-labelledby="module-heading">
    <h3 id="module-heading">Modulverwaltung – technischer Test</h3>
    <p>Appweite Einstellung in diesem Browserprofil. Keine Berechtigungsprüfung, keine echten Studiendaten.</p>
    <p>Systemkern: immer aktiv</p>
    <p role="status" data-testid="module-status">{notice}</p>
    <p data-testid="module-effective">{current ? (current.enabled ? 'Testmodul aktiv' : 'Testmodul inaktiv') : 'Testmodul nicht freigegeben – Zustand unbekannt'}</p>
    <div className="actions">
      {db && <button disabled={busy || coreBusy} onClick={() => void perform(db, 'refresh')}>Modulstatus prüfen</button>}
      {db && current && <button disabled={busy || coreBusy} aria-pressed={current.enabled} onClick={() => void perform(db, 'toggle', current)}>{current.enabled ? 'Testmodul deaktivieren' : 'Testmodul aktivieren'}</button>}
    </div>
    {db && visible && <div data-testid="optional-module">
      <h4>Synthetisches Testmodul</h4>
      <button disabled={busy} onClick={() => void perform(db, 'read')}>Testmoduldaten anzeigen</button>
      {data?.db === db && <ul data-testid="optional-records">{data.value.children.map(child =>
        <li key={child.id}>{child.label} · {child.id} · Eltern-ID {child.parentId} · Revision {child.revision}</li>
      )}</ul>}
    </div>}
    <details><summary>Geplante Bereiche (noch nicht verfügbar)</summary>
      <ul>{MODULES.filter(entry => !entry.available).map(entry => <li key={entry.id}>{entry.title} – {entry.target === 'mvp' ? 'MVP-Ziel' : 'Post-MVP'}, nicht verfügbar</li>)}</ul>
    </details>
  </section>;
}
