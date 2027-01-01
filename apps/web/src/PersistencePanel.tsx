import { useEffect, useRef, useState } from 'react';
import { inspectLocal, openLocal, persistenceMessage, requestPersistence } from '../../../packages/local-persistence/src/persistence';
import type { LocalPersistence, PersistenceResult } from '../../../packages/local-persistence/src/persistence';
import { SYNTHETIC_DB } from '../../../packages/local-persistence/src/synthetic';
import type { Parent } from '../../../packages/local-persistence/src/synthetic';
import type { UpgradeApproval } from '../../../packages/data-contract/src/schema';
import { MODULE_SCHEMA_VERSION, moduleConfig } from '../../../packages/module-shell/src/settings';
import type { ModuleRecords } from '../../../packages/module-shell/src/settings';
import { ModulePanel } from './ModulePanel';
const persistLabels: Record<PersistenceResult, string> = { granted: 'Persistenter Speicher gewährt; keine Datensicherung.', denied: 'Persistenter Speicher nicht gewährt.', unsupported: 'Persistenzanfrage nicht unterstützt.', error: 'Persistenzanfrage fehlgeschlagen.' };
export function PersistencePanel() {
  const connection = useRef<LocalPersistence<ModuleRecords> | null>(null);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const coreFailure = useRef(0);
  const [coreFailureVersion, setCoreFailureVersion] = useState(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('Testdatenbank noch nicht geöffnet.');
  const [row, setRow] = useState<Parent | undefined>();
  const [approval, setApproval] = useState<UpgradeApproval | null>(null);
  const [persist, setPersist] = useState<PersistenceResult | null>(null);
  useEffect(() => () => { pending.current?.abort(); connection.current?.close(); }, []);
  const close = () => { connection.current?.close(); connection.current = null; setReady(false); setRow(undefined); };
  async function connect(consent?: UpgradeApproval) {
    if (pending.current) return;
    close(); setApproval(null);
    const controller = new AbortController(); pending.current = controller; setBusy(true); setStatus('Testdatenbank wird geprüft …');
    try {
      const state = await inspectLocal({ name: SYNTHETIC_DB, signal: controller.signal });
      if (!consent && state.kind === 'existing' && state.version < MODULE_SCHEMA_VERSION) { setApproval({ from: state.version, to: MODULE_SCHEMA_VERSION }); setStatus('Schema-Migration erforderlich. Ohne Zustimmung bleibt der bisherige Stand unverändert.'); return; }
      const local = await openLocal(moduleConfig(), { name: SYNTHETIC_DB, signal: controller.signal, approval: consent, onVersionChange: () => { close(); setStatus('Datenbankversion geändert. Bitte erneut prüfen.'); } });
      if (controller.signal.aborted) { local.close(); setStatus('Öffnung beendet. Schema vor erneutem Versuch prüfen.'); return; }
      connection.current = local;
      const record = (await local.list('parents'))[0];
      if (connection.current !== local) return;
      setRow(record); setReady(true); setStatus(`Synthetische Testdatenbank bereit (Version ${MODULE_SCHEMA_VERSION}).`);
    } catch (error) { close(); setStatus(persistenceMessage(error)); }
    finally { if (pending.current === controller) { pending.current = null; setBusy(false); } }
  }
  async function save() {
    const local = connection.current;
    if (!local || busy) return;
    setBusy(true);
    try {
      const existing = (await local.list('parents'))[0];
      if (connection.current !== local) return;
      if (existing) { setRow(existing); setStatus('Vorhandener synthetischer Testdatensatz geladen.'); }
      else {
        const parent = local.newRecord('parents', { label: 'SYNTHETIC-WI003' });
        const child = local.newRecord('children', { label: 'SYNTHETIC-CHILD', parentId: parent.id });
        await local.write([{ kind: 'add', store: 'parents', record: parent }, { kind: 'add', store: 'children', record: child }]);
        if (connection.current !== local) return;
        setRow(parent); setStatus('Synthetischer Testdatensatz gespeichert.');
      }
    } catch (error) {
      if (connection.current === local) {
        // Invalidate in-flight module results immediately, before the next render.
        coreFailure.current++;
        setCoreFailureVersion(coreFailure.current);
        setStatus(persistenceMessage(error));
      }
    }
    finally { setBusy(false); }
  }
  return <section className="panel" aria-labelledby="persistence-heading">
    <h2 id="persistence-heading">Lokaler Speicher – technischer Test</h2>
    <p>Nur synthetische Testdaten. Noch keine persönlichen Studiendaten eingeben. Browserprofil, Origin und Speicherbereinigung begrenzen die Verfügbarkeit; ein geprüftes Backup mit Wiederherstellung ist vor echter Nutzung erforderlich.</p>
    <p role="status" data-testid="persistence-status">{status}</p>
    <div className="actions">
      <button disabled={busy} onClick={() => void connect()}>Testdatenbank prüfen und öffnen</button>
      {busy && pending.current && <button onClick={() => { pending.current?.abort(); setStatus('Abbruch angefordert …'); }}>Öffnung abbrechen</button>}
      {ready && <button disabled={busy} onClick={() => void save()}>Synthetischen Testdatensatz speichern / laden</button>}
      <button onClick={() => void requestPersistence().then(setPersist)}>Persistenten Speicher anfragen</button>
    </div>
    {approval && <div className="update"><p>Schema-Version {approval.from} → {approval.to}: Testdaten migrieren. Nach erfolgreicher Migration kein Downgrade.</p><button disabled={busy} onClick={() => void connect(approval)}>Schema-Migration bestätigen</button><button onClick={() => { setApproval(null); setStatus('Migration abgelehnt. Keine Änderung.'); }}>Ablehnen</button></div>}
    {row && <p data-testid="synthetic-record">{row.label} · {row.id} · {row.createdAt} · {row.updatedAt} · Revision {row.revision}</p>}
    <ModulePanel db={ready ? connection.current : null} coreBusy={busy} coreFailure={coreFailure} coreFailureVersion={coreFailureVersion} />
    {persist && <p role="status" data-testid="persist-result">{persistLabels[persist]}</p>}
  </section>;
}
