import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './harness';

test.describe('Commit message draft', () => {
  test('survives switching views and tabs, and clears after the commit', async ({
    sandbox,
    launch,
  }) => {
    const repo = sandbox.repo('one');
    const other = sandbox.repo('two');
    writeFileSync(join(repo, 'README.md'), '# changed\n');
    sandbox.git(repo, 'add', 'README.md');
    const page = await launch([repo, other]);

    await page.getByRole('tab', { name: /^Working Tree/ }).click();
    const summary = page.getByRole('textbox', { name: 'Commit summary' });
    const description = page.getByRole('textbox', { name: 'Commit description' });
    await summary.fill('half-written subject');
    await description.fill('and a body');

    await page.getByRole('tab', { name: /^Commits/ }).click();
    await page.getByRole('tab', { name: /^Working Tree/ }).click();
    await expect(summary).toHaveValue('half-written subject');

    await page.locator('#repo-tab-1').click();
    await page.getByRole('tab', { name: /^Working Tree/ }).click();
    await expect(summary).toHaveValue('');
    await page.locator('#repo-tab-0').click();
    await page.getByRole('tab', { name: /^Working Tree/ }).click();
    await expect(summary).toHaveValue('half-written subject');
    await expect(description).toHaveValue('and a body');

    await expect(page.getByRole('option', { name: /README\.md/ })).toBeVisible();
    await summary.press('ControlOrMeta+Enter');
    await expect
      .poll(() => sandbox.git(repo, 'log', '-1', '--format=%s'))
      .toBe('half-written subject');
    await expect(summary).toHaveValue('');
  });

  test('a repo opened mid-merge starts with the merge message', async ({ sandbox, launch }) => {
    const repo = sandbox.repo();
    sandbox.git(repo, 'checkout', '-q', '-b', 'feature');
    sandbox.commit(repo, 'README.md', '# feature\n', 'feature change');
    sandbox.git(repo, 'checkout', '-q', 'main');
    sandbox.commit(repo, 'README.md', '# main\n', 'main change');
    expect(sandbox.gitOk(repo, 'merge', 'feature')).toBe(false);
    const page = await launch([repo]);

    await page.getByRole('tab', { name: /^Working Tree/ }).click();
    await expect(page.getByRole('textbox', { name: 'Commit summary' })).toHaveValue(
      "Merge branch 'feature'"
    );
  });
});
