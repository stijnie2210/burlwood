import { acceptHMRUpdate, defineStore } from 'pinia';
import { ref, computed } from 'vue';
import {
  GetStatus,
  GetWorkingDiff,
  StageFile,
  UnstageFile,
  StageHunk,
  UnstageHunk,
  DiscardFile,
  StageFiles,
  UnstageFiles,
  UndoDiscard,
  DiscardHunk,
  DiscardFiles,
  UndoDiscards,
  FetchAll,
  PullBranch,
  Commit,
  GetAmendInfo,
  GetMergeKind,
  GetMergeMessage,
  IsInRebase,
  GetRebaseState,
  SyncAutostash,
} from '../../bindings/burlwood/app';
import type * as gitcli from '../../bindings/burlwood/internal/gitcli';
import type * as repo from '../../bindings/burlwood/internal/repo';
import { MergeKind } from '../../bindings/burlwood/internal/repo/models';
import { describeGitError } from '../utils/gitErrors';
import { useToastStore } from './toast';
import { isActive } from './repos';

export type FileStatus = repo.FileStatus;
export type FileDiff = repo.FileDiff;
export type Hunk = repo.Hunk;

export interface CommitDraft {
  summary: string;
  description: string;
  amend: boolean;
  amendPushed: boolean;
  // Text the app filled in (amend, MERGE_MSG), removed again when unedited and no longer relevant.
  prefill: { summary: string; description: string; from: 'amend' | 'merge' } | null;
}

export function emptyDraft(): CommitDraft {
  return { summary: '', description: '', amend: false, amendPushed: false, prefill: null };
}

export function buildHunkPatch(path: string, hunk: Hunk): string {
  const parts = [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    hunk.header,
    ...(hunk.lines ?? []).flatMap((l) => {
      const prefix = l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' ';
      const line = `${prefix}${l.content}`;
      return l.noNewline ? [line, '\\ No newline at end of file'] : [line];
    }),
  ];
  return parts.join('\n') + '\n';
}

export function isConflictedFile(f: FileStatus): boolean {
  return (
    f.staged === 'U' ||
    f.unstaged === 'U' ||
    (f.staged === 'A' && f.unstaged === 'A') ||
    (f.staged === 'D' && f.unstaged === 'D')
  );
}

export const useStagingStore = defineStore('staging', () => {
  const files = ref<FileStatus[]>([]);
  // Outside StagingView, which unmounts on every view or tab switch.
  const drafts = ref<Record<string, CommitDraft>>({});
  const loading = ref(false);
  const selectedPath = ref<string | null>(null);
  const selectedMode = ref<'staged' | 'unstaged'>('unstaged');
  const diff = ref<FileDiff[]>([]);
  const diffLoading = ref(false);
  const diffError = ref<string | null>(null);
  const mergeKind = ref<MergeKind>(MergeKind.MergeKindNone);
  const isInMerge = computed(() => mergeKind.value !== MergeKind.MergeKindNone);
  const mergeMessage = ref('');
  const isInRebase = ref(false);
  const rebaseState = ref<repo.RebaseState>({ step: 0, total: 0, message: '', onto: '' });

  const conflictedFiles = computed(() => files.value.filter(isConflictedFile));

  const unstagedFiles = computed(() =>
    files.value.filter((f) => !isConflictedFile(f) && f.unstaged !== ' ' && f.unstaged !== '')
  );

  const stagedFiles = computed(() =>
    files.value.filter(
      (f) => !isConflictedFile(f) && f.staged !== ' ' && f.staged !== '?' && f.staged !== ''
    )
  );

  const totalChanges = computed(() => files.value.length);

  // Null while a repo switch loads: the state below may still be the previous repo's.
  const loadedRepo = ref<string | null>(null);

  // Only the first load of a repo shows the loading state; later loads swap the list in place.
  async function load(repoPath: string) {
    if (!repoPath || !isActive(repoPath)) {
      return;
    }
    if (loadedRepo.value !== repoPath) {
      clear();
      loading.value = true;
    }
    try {
      try {
        await SyncAutostash(repoPath);
      } catch (e) {
        // genuine failure, not the normal "still waiting" case (that resolves with no error)
        console.error('SyncAutostash failed:', e);
      }
      const [statusResult, kind, mergeMsg, rebaseActive, rebaseInfo] = await Promise.all([
        GetStatus(repoPath),
        GetMergeKind(repoPath),
        GetMergeMessage(repoPath),
        IsInRebase(repoPath),
        GetRebaseState(repoPath),
      ]);
      if (!isActive(repoPath)) {
        return;
      }
      files.value = statusResult ?? [];
      mergeKind.value = kind;
      mergeMessage.value = mergeMsg;
      isInRebase.value = rebaseActive;
      rebaseState.value = rebaseInfo;
      loadedRepo.value = repoPath;
    } catch (e) {
      if (isActive(repoPath)) {
        useToastStore().error(e);
      }
    } finally {
      if (isActive(repoPath)) {
        loading.value = false;
      }
    }
  }

  // Background refresh (window focus): also re-reads the open diff, since the file may have
  // been edited elsewhere, without flashing the diff's loading state.
  async function refresh(repoPath: string) {
    await load(repoPath);
    const path = selectedPath.value;
    if (!path || !repoPath) {
      return;
    }
    const stillChanged = files.value.some((f) => f.path === path);
    if (!stillChanged) {
      clearSelection();
      return;
    }
    await reloadDiff(repoPath);
  }

  async function selectFile(repoPath: string, path: string, mode: 'staged' | 'unstaged') {
    selectedPath.value = path;
    selectedMode.value = mode;
    diffLoading.value = true;
    diff.value = [];
    diffError.value = null;
    try {
      const result = await GetWorkingDiff(repoPath, path, mode === 'staged');
      if (isActive(repoPath) && selectedPath.value === path) {
        diff.value = result ?? [];
      }
    } catch (e) {
      if (isActive(repoPath)) {
        diffError.value = describeGitError(e).message;
      }
    } finally {
      diffLoading.value = false;
    }
  }

  // Swaps the open diff in place (no loading state), so staging a hunk keeps your scroll position.
  async function reloadDiff(repoPath: string) {
    const path = selectedPath.value;
    if (!path) {
      return;
    }
    try {
      const result = await GetWorkingDiff(repoPath, path, selectedMode.value === 'staged');
      if (!isActive(repoPath) || selectedPath.value !== path) {
        return;
      }
      diff.value = result ?? [];
      diffError.value = null;
    } catch (e) {
      diffError.value = describeGitError(e).message;
    }
  }

  async function stageFile(repoPath: string, path: string) {
    await StageFile(repoPath, path);
    await load(repoPath);
  }

  async function unstageFile(repoPath: string, path: string) {
    await UnstageFile(repoPath, path);
    await load(repoPath);
  }

  async function stageFiles(repoPath: string, paths: string[]) {
    await StageFiles(repoPath, paths);
    await load(repoPath);
  }

  async function unstageFiles(repoPath: string, paths: string[]) {
    await UnstageFiles(repoPath, paths);
    await load(repoPath);
  }

  async function stageHunk(repoPath: string, path: string, hunk: Hunk) {
    const patch = buildHunkPatch(path, hunk);
    await StageHunk(repoPath, patch);
    await load(repoPath);
    if (selectedPath.value === path) {
      await reloadDiff(repoPath);
    }
  }

  async function unstageHunk(repoPath: string, path: string, hunk: Hunk) {
    const patch = buildHunkPatch(path, hunk);
    await UnstageHunk(repoPath, patch);
    await load(repoPath);
    if (selectedPath.value === path) {
      await reloadDiff(repoPath);
    }
  }

  async function discardFile(repoPath: string, path: string): Promise<gitcli.DiscardSnapshot> {
    const snapshot = await DiscardFile(repoPath, path);
    await load(repoPath);
    if (selectedPath.value === path) {
      diff.value = [];
      selectedPath.value = null;
    }
    return snapshot;
  }

  async function discardHunk(
    repoPath: string,
    path: string,
    hunk: Hunk
  ): Promise<gitcli.DiscardSnapshot> {
    const snapshot = await DiscardHunk(repoPath, path, buildHunkPatch(path, hunk));
    await refresh(repoPath);
    return snapshot;
  }

  async function discardFiles(
    repoPath: string,
    paths: string[]
  ): Promise<gitcli.DiscardSnapshot[]> {
    const snapshots = (await DiscardFiles(repoPath, paths)) ?? [];
    await refresh(repoPath);
    return snapshots;
  }

  async function undoDiscards(repoPath: string, snapshots: gitcli.DiscardSnapshot[]) {
    await UndoDiscards(repoPath, snapshots);
  }

  async function undoDiscard(repoPath: string, snapshot: gitcli.DiscardSnapshot) {
    await UndoDiscard(repoPath, snapshot);
  }

  async function fetchAll(repoPath: string) {
    await FetchAll(repoPath);
  }

  async function pullBranch(repoPath: string, mode: string) {
    try {
      await PullBranch(repoPath, mode);
    } finally {
      // even a failed pull (e.g. merge conflict) needs load() for the conflict UI to show up
      await load(repoPath);
    }
  }

  async function commit(repoPath: string, message: string, amend: boolean) {
    await Commit(repoPath, message, amend);
    selectedPath.value = null;
    diff.value = [];
    await load(repoPath);
  }

  async function getAmendInfo(repoPath: string): Promise<gitcli.AmendInfo> {
    return GetAmendInfo(repoPath);
  }

  function clearSelection() {
    selectedPath.value = null;
    diff.value = [];
  }

  function setSelectedConflict(path: string) {
    selectedPath.value = path;
    selectedMode.value = 'unstaged';
    diff.value = [];
  }

  function updateDraft(repoPath: string, patch: Partial<CommitDraft>) {
    drafts.value[repoPath] = { ...(drafts.value[repoPath] ?? emptyDraft()), ...patch };
  }

  function clearDraft(repoPath: string) {
    delete drafts.value[repoPath];
  }

  function clear() {
    loadedRepo.value = null;
    files.value = [];
    selectedPath.value = null;
    diff.value = [];
    mergeKind.value = MergeKind.MergeKindNone;
    mergeMessage.value = '';
    isInRebase.value = false;
    rebaseState.value = { step: 0, total: 0, message: '', onto: '' };
  }

  return {
    files,
    loadedRepo,
    drafts,
    updateDraft,
    clearDraft,
    loading,
    selectedPath,
    selectedMode,
    diff,
    diffLoading,
    diffError,
    mergeKind,
    isInMerge,
    mergeMessage,
    isInRebase,
    rebaseState,
    conflictedFiles,
    unstagedFiles,
    stagedFiles,
    totalChanges,
    load,
    selectFile,
    stageFile,
    unstageFile,
    stageFiles,
    unstageFiles,
    stageHunk,
    unstageHunk,
    discardFile,
    discardHunk,
    discardFiles,
    undoDiscards,
    undoDiscard,
    fetchAll,
    pullBranch,
    commit,
    getAmendInfo,
    clearSelection,
    refresh,
    setSelectedConflict,
    clear,
  };
});

// Without this, editing a store during `wails3 dev` keeps the old instance (and its old logic)
// running until a full reload.
if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useStagingStore, import.meta.hot));
}
