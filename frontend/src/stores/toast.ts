import { acceptHMRUpdate, defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { describeGitError } from '../utils/gitErrors';
import { useReposStore } from './repos';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
  danger?: boolean;
}

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
  duration: number;
  action?: ToastAction;
  detail?: string;
  paused?: boolean;
  repoPath?: string;
  parked?: boolean;
}

const PREVIEW_LIMIT = 160;
const UNDO_WINDOW_MS = 10000;

export function isLongMessage(message: string): boolean {
  return message.length > PREVIEW_LIMIT || message.includes('\n');
}

let nextId = 1;

export const useToastStore = defineStore('toast', () => {
  const toasts = ref<Toast[]>([]);
  const timers = new Map<number, { handle: ReturnType<typeof setTimeout>; deadline: number }>();
  const remaining = new Map<number, number>();

  function schedule(id: number, ms: number) {
    timers.set(id, { handle: setTimeout(() => dismiss(id), ms), deadline: Date.now() + ms });
  }

  function activePath(): string | undefined {
    const repos = useReposStore();
    // While the session restores no tab is active yet; those messages are about the app as a whole.
    return repos.restoring ? undefined : repos.activeRepo?.path;
  }

  const visible = computed(() => {
    const active = useReposStore().activeRepo?.path;
    return toasts.value.filter((t) => !t.repoPath || t.repoPath === active);
  });

  function push(
    message: string,
    type: ToastType = 'info',
    duration?: number,
    action?: ToastAction,
    detail?: string,
    repoPath = activePath()
  ) {
    const ms = duration ?? (isLongMessage(message) ? 0 : type === 'error' ? 7000 : 3500);
    const id = nextId++;
    toasts.value.push({ id, message, type, duration: ms, action, detail, repoPath });
    if (ms > 0) {
      schedule(id, ms);
    }
    if (repoPath && repoPath !== useReposStore().activeRepo?.path) {
      park(id);
    }
    return id;
  }

  function park(id: number) {
    const t = toasts.value.find((x) => x.id === id);
    if (t && !t.parked) {
      pause(id);
      t.parked = true;
    }
  }

  function unpark(id: number) {
    const t = toasts.value.find((x) => x.id === id);
    if (t?.parked) {
      t.parked = false;
      resume(id);
    }
  }

  watch(
    () => useReposStore().activeRepo?.path,
    (active) => {
      for (const t of toasts.value) {
        if (t.repoPath && t.repoPath !== active) {
          park(t.id);
        } else {
          unpark(t.id);
        }
      }
    }
  );

  watch(
    () => useReposStore().tabs.map((t) => t.path),
    (open) => {
      toasts.value
        .filter((t) => t.repoPath && !open.includes(t.repoPath))
        .forEach((t) => dismiss(t.id));
    }
  );

  // Hovering or focusing a toast holds it, so an Undo can't expire while you reach for it.
  function pause(id: number) {
    const timer = timers.get(id);
    const t = toasts.value.find((x) => x.id === id);
    if (!timer || !t) {
      return;
    }
    clearTimeout(timer.handle);
    timers.delete(id);
    remaining.set(id, Math.max(1000, timer.deadline - Date.now()));
    t.paused = true;
  }

  function resume(id: number) {
    const ms = remaining.get(id);
    const t = toasts.value.find((x) => x.id === id);
    if (ms === undefined || !t) {
      return;
    }
    remaining.delete(id);
    t.paused = false;
    schedule(id, ms);
  }

  function undoLatest(): boolean {
    const t = [...visible.value].reverse().find((x) => x.action?.label === 'Undo');
    if (!t?.action) {
      return false;
    }
    dismiss(t.id);
    t.action.run();
    return true;
  }

  function dismiss(id: number) {
    const timer = timers.get(id);
    if (timer) {
      clearTimeout(timer.handle);
      timers.delete(id);
    }
    remaining.delete(id);
    const i = toasts.value.findIndex((t) => t.id === id);
    if (i !== -1) {
      toasts.value.splice(i, 1);
    }
  }

  function success(message: string, repoPath?: string) {
    return push(message, 'success', undefined, undefined, undefined, repoPath ?? activePath());
  }
  // Accepts raw errors from git calls and shows them as a sentence with a next step.
  function error(err: unknown, repoPath?: string) {
    const { message, detail } = describeGitError(err);
    return push(message, 'error', undefined, undefined, detail, repoPath ?? activePath());
  }
  // sticky: for an undo too costly to lose to a timer (a rewritten branch); it stays until dismissed.
  function withUndo(message: string, undo: () => void | Promise<void>, sticky = false) {
    return push(message, 'info', sticky ? 0 : UNDO_WINDOW_MS, { label: 'Undo', run: undo });
  }

  // A hint that sends the user to the Working Tree stays until they get there: left up, it
  // would cover the conflict view's Save & Stage button.
  const workingTreeHints = new Set<number>();
  const workingTreeOpen = ref(false);

  function workingTreeHint(message: string) {
    if (workingTreeOpen.value) {
      return push(message, 'info', 6000);
    }
    const id = push(message, 'info', 0);
    workingTreeHints.add(id);
    return id;
  }

  function setWorkingTreeOpen(open: boolean) {
    workingTreeOpen.value = open;
    if (open) {
      workingTreeHints.forEach(dismiss);
      workingTreeHints.clear();
    }
  }

  return {
    toasts,
    visible,
    workingTreeOpen,
    push,
    dismiss,
    pause,
    resume,
    undoLatest,
    success,
    error,
    withUndo,
    workingTreeHint,
    setWorkingTreeOpen,
  };
});

// Without this, editing a store during `wails3 dev` keeps the old instance (and its old logic)
// running until a full reload.
if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useToastStore, import.meta.hot));
}
