import {
  collection,
  deleteDoc,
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
/**
 * Ids created in this browser since the latest snapshot. They are the only local
 * records allowed to be written before Firestore confirms them; anything else that
 * is missing from the latest snapshot is treated as deleted and never written back.
 */
const createdSinceSnapshot = new Set<string>();
let snapshotTaken = false;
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
      (knownRemoteIds.has(c.id) || createdSinceSnapshot.has(c.id))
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
    if (applyingRemote || !snapshotTaken) return;
    for (const c of db.customers) {
      if (!knownRemoteIds.has(c.id)) createdSinceSnapshot.add(c.id);
    }
    void pushCustomersToFirestore(db.customers);
  });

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
      snapshotTaken = true;
      // A create is confirmed once Firestore hands it back.
      for (const id of Array.from(createdSinceSnapshot)) {
        if (knownRemoteIds.has(id)) createdSinceSnapshot.delete(id);
      }
      applyingRemote = true;
      try {
        storageService.updateDatabase((db) => {
          const byId = new Map(db.customers.map((c) => [c.id, c]));
          const remoteIds = new Set(incoming.map((c) => c.id));
          // Anything the latest snapshot no longer holds was deleted elsewhere:
          // drop it from the cache so a stale copy can never be written back.
          for (const id of Array.from(byId.keys())) {
            if (!remoteIds.has(id) && !createdSinceSnapshot.has(id)) byId.delete(id);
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

/** Delete a client document in Firestore so it cannot come back from any cache. */
export async function deleteCustomerFromFirestore(customerId: string): Promise<boolean> {
  if (!auth.currentUser) return false;
  try {
    await deleteDoc(doc(firestoreDb, 'customers', customerId));
    knownRemoteIds.delete(customerId);
    lastPushedHash.delete(customerId);
    createdSinceSnapshot.delete(customerId);
    return true;
  } catch {
    return false;
  }
}

export function stopCustomerSync(): void {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  storageService.setRemoteSyncHandler(null);
}
