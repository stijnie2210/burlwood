import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Sandbox } from './harness';

function repos(sandbox: Sandbox, names: string[]): string[] {
  return names.map((name) => {
    mkdirSync(join(sandbox.home, name, '..'), { recursive: true });
    return sandbox.repo(name);
  });
}

function sessionTabs(sandbox: Sandbox): string[] {
  const session = JSON.parse(readFileSync(join(sandbox.configDir(), 'session.json'), 'utf8'));
  return session.tabs.map((t: { name: string }) => t.name);
}

test.describe('Repo tabs', () => {
  test('⌘1–9 pick a tab, ⌥⌘1/2 the view, ⌃Tab and ⌘⇧] cycle', async ({ sandbox, launch }) => {
    const page = await launch(repos(sandbox, ['one', 'two', 'three', 'four']));
    const selected = page.locator('[role="tab"][aria-selected="true"][id^="repo-tab-"]');

    await page.keyboard.press('ControlOrMeta+Digit2');
    await expect(selected).toContainText('two');
    await page.keyboard.press('ControlOrMeta+Digit9');
    await expect(selected).toContainText('four');
    await page.keyboard.press('Control+Tab');
    await expect(selected).toContainText('one');
    await page.keyboard.press('Control+Shift+Tab');
    await expect(selected).toContainText('four');
    await page.keyboard.press('ControlOrMeta+Shift+BracketRight');
    await expect(selected).toContainText('one');
    await page.keyboard.press('ControlOrMeta+BracketLeft');
    await expect(selected).toContainText('four');

    await page.keyboard.press('ControlOrMeta+Alt+Digit2');
    await expect(page.getByRole('tab', { name: /^Working Tree/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(selected).toContainText('four');
    await page.keyboard.press('ControlOrMeta+Alt+Digit1');
    await expect(page.getByRole('tab', { name: /^Commits/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  test('arrow keys move between tabs, Enter opens one, Delete closes it', async ({
    sandbox,
    launch,
  }) => {
    const page = await launch(repos(sandbox, ['one', 'two', 'three']));
    const first = page.locator('#repo-tab-0');
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#repo-tab-1')).toBeFocused();
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page.locator('#repo-tab-1')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#repo-tab-1')).toHaveAttribute('tabindex', '0');
    await expect(first).toHaveAttribute('tabindex', '-1');

    await page.keyboard.press('Delete');
    await expect.poll(() => sessionTabs(sandbox)).toEqual(['one', 'three']);
    await expect(page.locator('#repo-tab-1')).toBeFocused();
    await expect(page.locator('#repo-tab-1')).toContainText('three');
  });

  test('a middle click closes a tab', async ({ sandbox, launch }) => {
    const page = await launch(repos(sandbox, ['one', 'two', 'three']));
    await page.locator('#repo-tab-1').click({ button: 'middle' });
    await expect.poll(() => sessionTabs(sandbox)).toEqual(['one', 'three']);
  });

  test('repos with the same name show the folder that tells them apart', async ({
    sandbox,
    launch,
  }) => {
    const page = await launch(repos(sandbox, ['work/app', 'hobby/app', 'api']));
    await expect(page.locator('#repo-tab-0')).toContainText(/app\s*— work/);
    await expect(page.locator('#repo-tab-1')).toContainText(/app\s*— hobby/);
    await expect(page.locator('#repo-tab-2')).not.toContainText('—');
    await expect(page.locator('.repo-btn')).toContainText(/app\s*— work/);
  });

  test('the active tab stays in view when tabs overflow', async ({ sandbox, launch, page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map(
      (n) => `repository-${n}`
    );
    await launch(repos(sandbox, names));
    await page.keyboard.press('ControlOrMeta+Digit9');

    const strip = page.locator('.tab-strip');
    const last = page.locator(`#repo-tab-${names.length - 1}`);
    await expect(last).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(async () => {
        const s = await strip.boundingBox();
        const t = await last.boundingBox();
        return !!s && !!t && t.x >= s.x && t.x + t.width <= s.x + s.width + 1;
      })
      .toBe(true);

    await page.getByRole('button', { name: 'Show all tabs' }).click();
    const picker = page.locator('.repo-picker');
    await expect(picker.getByText('Open', { exact: true })).toBeVisible();
    await expect(picker.locator('[aria-current="true"]')).toBeFocused();
    await picker.locator('.picker-tab').first().click();
    await expect(page.locator('#repo-tab-0')).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(async () => {
        const s = await strip.boundingBox();
        const t = await page.locator('#repo-tab-0').boundingBox();
        return !!s && !!t && t.x >= s.x - 1;
      })
      .toBe(true);
  });
});
