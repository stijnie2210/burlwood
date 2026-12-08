import { join } from 'node:path';
import { test, expect, type Sandbox } from './harness';

function pushedRepo(sandbox: Sandbox, name = 'repo') {
  const repo = sandbox.repo(name);
  const remote = sandbox.bareRemote(repo);
  sandbox.git(repo, 'push', '-q', '-u', 'origin', 'HEAD');
  return { repo, remote };
}

function teammatePushes(sandbox: Sandbox, remote: string) {
  const other = join(sandbox.home, 'teammate');
  sandbox.git(sandbox.home, 'clone', '-q', remote, other);
  sandbox.git(other, 'config', 'user.email', 'other@example.com');
  sandbox.git(other, 'config', 'user.name', 'Other');
  sandbox.commit(other, 'b.txt', 'b\n', 'their work');
  sandbox.git(other, 'push', '-q');
}

function toasts(page: import('@playwright/test').Page) {
  return page.locator('.toast-stack .toast');
}

test.describe('Rejected push', () => {
  test('after an amend: a red force push that replaces the old commit', async ({
    sandbox,
    launch,
  }) => {
    const { repo, remote } = pushedRepo(sandbox);
    sandbox.git(repo, 'commit', '-q', '--amend', '-m', 'initial commit, amended');
    const page = await launch([repo]);

    await page.keyboard.press('ControlOrMeta+KeyP');
    const toast = toasts(page).filter({ hasText: 'You rewrote main' });
    await expect(toast).toBeVisible();
    const force = toast.getByRole('button', { name: 'Force push (with lease)' });
    const bg = await force.evaluate((el) => getComputedStyle(el).backgroundColor);
    const danger = await force.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.background = 'var(--danger-fill)';
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    });
    expect(bg).toBe(danger);

    await force.click();
    await expect
      .poll(() => sandbox.git(remote, 'log', '-1', '--format=%s', 'main'))
      .toBe('initial commit, amended');
  });

  test('when the remote has new commits: Pull and push, no force push', async ({
    sandbox,
    launch,
  }) => {
    const { repo, remote } = pushedRepo(sandbox);
    teammatePushes(sandbox, remote);
    sandbox.commit(repo, 'a.txt', 'a\n', 'my work');
    const page = await launch([repo]);

    await page.keyboard.press('ControlOrMeta+KeyP');
    const toast = toasts(page).filter({ hasText: "doesn't have yet" });
    await expect(toast).toBeVisible();
    await expect(toast.getByRole('button', { name: /Force push/ })).toHaveCount(0);

    await toast.getByRole('button', { name: 'Pull and push' }).click();
    await expect.poll(() => sandbox.git(remote, 'log', '--format=%s', 'main')).toContain('my work');
    expect(sandbox.git(remote, 'log', '--format=%s', 'main')).toContain('their work');
  });

  test('after an amend that a teammate built on: no pull, no force push, an explanation', async ({
    sandbox,
    launch,
  }) => {
    const { repo, remote } = pushedRepo(sandbox);
    teammatePushes(sandbox, remote);
    sandbox.git(repo, 'commit', '-q', '--amend', '-m', 'initial commit, amended');
    const page = await launch([repo]);

    await page.keyboard.press('ControlOrMeta+KeyP');
    const toast = toasts(page).filter({ hasText: 'has new commits on top of the old version' });
    await expect(toast).toBeVisible();
    await expect(toast.getByRole('button', { name: /Force push|Pull and push/ })).toHaveCount(0);
    await toast.getByRole('button', { name: 'Details' }).click();
    await expect(page.getByText(/Pulling would bring your old commits back/)).toBeVisible();
  });

  test("a repo's toast waits while another tab is active", async ({ sandbox, launch }) => {
    const { repo } = pushedRepo(sandbox, 'one');
    sandbox.git(repo, 'commit', '-q', '--amend', '-m', 'amended');
    const other = sandbox.repo('two');
    const page = await launch([repo, other]);

    await page.keyboard.press('ControlOrMeta+KeyP');
    const toast = toasts(page).filter({ hasText: 'You rewrote main' });
    await expect(toast).toBeVisible();

    await page.locator('#repo-tab-1').click();
    await expect(toast).toHaveCount(0);
    await page.locator('#repo-tab-0').click();
    await expect(toast).toBeVisible();
  });
});
