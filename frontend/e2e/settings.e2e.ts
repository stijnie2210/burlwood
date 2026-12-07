import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Sandbox } from './harness';

function savedPrefs(sandbox: Sandbox) {
  return JSON.parse(readFileSync(join(sandbox.configDir(), 'prefs.json'), 'utf8'));
}

test.describe('Settings', () => {
  test('applies each change at once, with nothing to save', async ({ sandbox, launch }) => {
    const page = await launch([sandbox.repo()]);
    await page.getByRole('button', { name: 'Settings' }).click();

    // The switch's own input is hidden; its row is a <label>, so clicking the text flips it.
    await page.getByText('Remove branches deleted on the remote').click();
    await expect(
      page.getByRole('checkbox', { name: 'Remove branches deleted on the remote' })
    ).toBeChecked();
    await page.getByRole('radio', { name: 'Absolute' }).check();
    await page.getByLabel('Lines of context in diffs').selectOption('5');
    await expect
      .poll(() => savedPrefs(sandbox))
      .toMatchObject({
        pruneOnFetch: true,
        dateFormat: 'absolute',
        diffContextLines: 5,
      });
    await expect(page.getByText('Shown as 17 Jun')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  });

  test('keeps a typed editor command when Esc closes it', async ({ sandbox, launch }) => {
    const page = await launch([sandbox.repo()]);
    await page.getByRole('button', { name: 'Settings' }).click();

    await page.getByLabel('Open files with').fill('zed');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => savedPrefs(sandbox).editor).toBe('zed');

    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Open files with')).toHaveValue('zed');
    await expect(page.getByRole('button', { name: 'Zed' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('keeps keyboard focus inside and the app behind it inert', async ({ sandbox, launch }) => {
    const page = await launch([sandbox.repo()]);
    await page.getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog');
    await expect(page.locator('#app')).toHaveAttribute('inert', '');

    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      await expect
        .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#app')).not.toHaveAttribute('inert');
  });
});
