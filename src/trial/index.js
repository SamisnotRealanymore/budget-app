// Trying the app without an account: the real screens on a made-up budget, kept in memory only.
import { Backend } from '../budget/backend.js';
import { localDay } from '../budget/dates.js';
import { sampleProject, sampleRecords } from './sample.js';
import { TrialStore } from './store.js';

/** A backend filled with the sample budget. `changed()` says whether the visitor has edited it. */
export async function openSample() {
  const store = new TrialStore();
  const backend = new Backend(store);
  await store.batch(sampleRecords(localDay(), backend.id('settings')));
  const project = sampleProject(localDay());
  await store.batch(project.records);
  for (const [id, bytes] of project.files) await store.files.put(id, bytes);
  let changed = false;
  store.onChange(() => {
    changed = true;
  });
  return { store, backend, changed: () => changed };
}

/** Bank alerts need an account: there is nothing to check and nothing waiting. */
export const noAlerts = {
  status: async () => ({ connected: false, since: null, lastSeen: null, lastError: null, checkins: false }),
  pull: async () => null,
};
