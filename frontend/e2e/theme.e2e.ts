import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect, type Sandbox } from './harness';

function surfaceBase(page: Page) {
  return page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--surface-base').trim()
  );
}

function savedTheme(sandbox: Sandbox): string {
  return JSON.parse(readFileSync(join(sandbox.configDir(), 'prefs.json'), 'utf8')).theme;
}

async function chooseTheme(page: Page, label: 'System' | 'Light' | 'Dark') {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: label }).check();
  await page.getByRole('button', { name: 'Save' }).click();
}

test.describe('Appearance', () => {
  // Server mode reports no dark system, so the default (System) resolves to light here.
  test('follows the system by default', async ({ sandbox, launch }) => {
    const page = await launch([sandbox.repo()]);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await surfaceBase(page)).toBe('#fbfbfa');
  });

  test('switches to dark and back without a restart', async ({ sandbox, launch }) => {
    const page = await launch([sandbox.repo()]);

    await chooseTheme(page, 'Dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await surfaceBase(page)).toBe('#1a1816');
    expect(savedTheme(sandbox)).toBe('dark');

    await chooseTheme(page, 'Light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(savedTheme(sandbox)).toBe('light');
  });

  test('System follows what the backend reports', async ({ sandbox, launch }) => {
    const page = await launch([sandbox.repo()]);
    await chooseTheme(page, 'Dark');
    await chooseTheme(page, 'System');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(savedTheme(sandbox)).toBe('system');
  });
});
