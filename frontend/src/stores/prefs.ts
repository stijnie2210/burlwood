import { acceptHMRUpdate, defineStore } from 'pinia';
import { ref } from 'vue';
import { GetPrefs, SavePrefs } from '../../bindings/burlwood/app';
import type * as repo from '../../bindings/burlwood/internal/repo';

export type AppPrefs = repo.AppPrefs;

export const usePrefsStore = defineStore('prefs', () => {
  const prefs = ref<AppPrefs>({
    editor: '',
    autoFetchEnabled: true,
    autoFetchIntervalSecs: 60,
    commitGraphLimit: 2000,
    diffContextLines: 3,
    dateFormat: 'relative',
    pullMode: 'ff',
    pruneOnFetch: false,
    stashIncludeUntracked: false,
    theme: 'system',
  });
  const loaded = ref(false);
  const modalOpen = ref(false);
  const now = ref(Date.now());

  setInterval(() => {
    now.value = Date.now();
  }, 60_000);

  async function load() {
    try {
      prefs.value = await GetPrefs();
    } finally {
      loaded.value = true;
    }
  }

  // Applied before the write so quick successive changes (Settings saves each one) build on each other.
  async function save(updates: Partial<AppPrefs>) {
    const previous = prefs.value;
    const next = { ...previous, ...updates };
    prefs.value = next;
    try {
      await SavePrefs(next);
    } catch (e) {
      if (prefs.value === next) {
        prefs.value = previous;
      }
      throw e;
    }
  }

  function openModal() {
    modalOpen.value = true;
  }

  function closeModal() {
    modalOpen.value = false;
  }

  return { prefs, loaded, modalOpen, now, load, save, openModal, closeModal };
});

// Without this, editing a store during `wails3 dev` keeps the old instance (and its old logic)
// running until a full reload.
if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(usePrefsStore, import.meta.hot));
}
