import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db as firestoreDb } from '../firebase';
import { Customer } from '../types/models';
import { storageService } from './storageService';

/**
 * Central leads sync: Firestore `customers` collection is the source of truth
 * shared by all signed-in users. localStorage remains a fast local cache.
 * - Remote changes merge into the local DB live (newest updatedAt wins).
 * - Local saves write new/changed customers through to Firestore.
 */

const lastPushedHash = new Map<string, string>();
/**
 * Ids that exist in the Firestore `customers` collection as of the last snapshot.
 * Sheet-owned records (id `sheet-...`) are created and deleted by the sheet sync,
 * so the local cache must never write one back after the sheet removed it.
 */
const knownRemoteIds = new Set<string>();
let unsubscribe: Unsubscribe | null = null;
let applyingRemote = false;

function customerHash(c: Customer): string {
  return JSON.stringify(c);
}

export async function pushCustomersToFirestore(customers: Customer[]): Promise<void> {
  if (!auth.currentUser) return;
  const changed = customers.filter(
    (c) =>
      lastPushedHash.get(c.id) !== customerHash(c) &&
      (!c.id.startsWith('sheet-') || knownRemoteIds.has(c.id))
  );
  for (const c of changed.slice(0, 50)) {
    try {
      await setDoc(doc(firestoreDb, 'customers', c.id), JSON.parse(JSON.stringify(c)), {
        merge: true,
      });
      lastPushedHash.set(c.id, customerHash(c));
    } catch {
      // Rule/permission failures are ignored here; the local cache keeps the data.
    }
  }
}

export function startCustomerSync(): void {
  if (unsubscribe || !auth.currentUser) return;

  // Register the write-through hook once.
  storageService.setRemoteSyncHandler((db) => {
    if (!applyingRemote) {
      void pushCustomersToFirestore(db.customers);
    }
  });

  // Initial push of whatever the local cache already holds.
  void pushCustomersToFirestore(storageService.loadDatabase().customers);

  unsubscribe = onSnapshot(
    collection(firestoreDb, 'customers'),
    (snapshot) => {
      const incoming: Customer[] = [];
      knownRemoteIds.clear();
      snapshot.forEach((d) => {
        incoming.push(d.data() as Customer);
        knownRemoteIds.add(d.id);
        lastPushedHash.set(d.id, JSON.stringify(d.data()));
      });
      applyingRemote = true;
      try {
        storageService.updateDatabase((db) => {
          const byId = new Map(db.customers.map((c) => [c.id, c]));
          const remoteIds = new Set(incoming.map((c) => c.id));
          // Sheet-synced leads removed from the sheet are removed here too.
          for (const id of Array.from(byId.keys())) {
            if (id.startsWith('sheet-') && !remoteIds.has(id)) byId.delete(id);
          }
          for (const remote of incoming) {
            const local = byId.get(remote.id);
            if (!local || String(remote.lastContactAt ?? '') >= String(local.lastContactAt ?? '')) {
              byId.set(remote.id, remote);
            }
          }
          return { ...db, customers: Array.from(byId.values()) };
        });
      } finally {
        applyingRemote = false;
      }
      // Nudge the UI to re-render with merged data.
      window.dispatchEvent(new CustomEvent('crm-remote-sync'));
    },
    () => {
      // Snapshot errors (rules still propagating) are safe to ignore; cache keeps working.
    }
  );
}

export function stopCustomerSync(): void {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  storageService.setRemoteSyncHandler(null);
}
