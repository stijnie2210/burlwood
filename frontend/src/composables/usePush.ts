import { PushBranch } from '../../bindings/burlwood/app';
import type * as gitcli from '../../bindings/burlwood/internal/gitcli';
import { useToastStore } from '../stores/toast';
import { useBranchesStore } from '../stores/branches';
import { useCommitsStore } from '../stores/commits';
import { usePrefsStore } from '../stores/prefs';
import { useReposStore } from '../stores/repos';
import { useStagingStore } from '../stores/staging';

async function reload(repoPath: string) {
  if (useReposStore().activeRepo?.path !== repoPath) {
    return;
  }
  await Promise.all([useBranchesStore().load(repoPath), useCommitsStore().load(repoPath)]);
}

async function forcePush(repoPath: string, branch: string) {
  const toast = useToastStore();
  try {
    const forced = await PushBranch(repoPath, branch, true);
    toast.success(`Force pushed ${forced.branch} → ${forced.upstream}`, repoPath);
    await reload(repoPath);
  } catch (e) {
    toast.error(e, repoPath);
  }
}

// In Fetch All mode a fetch alone wouldn't let the push through.
async function pullThenPush(repoPath: string, branch: string) {
  const toast = useToastStore();
  const pref = usePrefsStore().prefs.pullMode;
  const mode = pref && pref !== 'fetch' ? pref : 'ff';
  try {
    await useStagingStore().pullBranch(repoPath, mode);
    useBranchesStore().markFetched(repoPath);
  } catch (e) {
    toast.error(e, repoPath);
    await reload(repoPath);
    return;
  }
  await reload(repoPath);
  try {
    await pushWithFeedback(repoPath, branch);
  } catch (e) {
    toast.error(e, repoPath);
  }
}

function isCurrentBranch(repoPath: string, branch: string): boolean {
  return (
    useReposStore().activeRepo?.path === repoPath &&
    useBranchesStore().local.some((b) => b.isCurrent && b.name === branch)
  );
}

function reportRejection(repoPath: string, res: gitcli.PushResult) {
  const toast = useToastStore();
  if (!res.remoteHasNew) {
    toast.push(
      `You rewrote ${res.branch} after pushing it (amend or rebase), so ${res.upstream} still has the old commits. Force pushing replaces them with yours.`,
      'error',
      0,
      {
        label: 'Force push (with lease)',
        danger: true,
        run: () => forcePush(repoPath, res.branch),
      },
      res.detail,
      repoPath
    );
    return;
  }
  if (res.rewrote) {
    const why = `Pulling would bring your old commits back next to the new ones, and a force push would remove the new commits on ${res.upstream}. Look at both in the graph, then rebase ${res.branch} onto ${res.upstream}.`;
    toast.push(
      `You rewrote ${res.branch} after pushing it, and ${res.upstream} has new commits on top of the old version. See Details.`,
      'error',
      0,
      undefined,
      `${why}\n\n${res.detail}`,
      repoPath
    );
    return;
  }
  // No force push here: --force-if-includes refuses it while the remote has commits we never had.
  const behind = `${res.upstream} has commits that ${res.branch} doesn't have yet, pushed from somewhere else.`;
  if (isCurrentBranch(repoPath, res.branch)) {
    toast.push(
      `${behind} Pull them in first, then push.`,
      'error',
      0,
      { label: 'Pull and push', run: () => pullThenPush(repoPath, res.branch) },
      res.detail,
      repoPath
    );
    return;
  }
  toast.push(
    `${behind} Check out ${res.branch} and pull, then push.`,
    'error',
    0,
    undefined,
    res.detail,
    repoPath
  );
}

export async function pushWithFeedback(repoPath: string, branch = '') {
  const res = await PushBranch(repoPath, branch, false);
  if (res.rejected) {
    reportRejection(repoPath, res);
    return;
  }
  useToastStore().success(
    res.setUpstream
      ? `Pushed ${res.branch} → ${res.upstream} (now tracking it)`
      : `Pushed ${res.branch} → ${res.upstream}`,
    repoPath
  );
  await reload(repoPath);
}
