import { ref } from 'vue';

// Canvas can't follow CSS variables, so whatever caches a token's value reads this and redraws when it changes.
export const themeVersion = ref(0);

export function notifyThemeChanged(): void {
  themeVersion.value++;
}

// The Go side resolves "system" and sends "light" or "dark"; anything else keeps the dark tokens in :root.
export function applyTheme(theme: unknown): void {
  const next = theme === 'light' ? 'light' : 'dark';
  const root = document.documentElement;
  if (root.dataset.theme === next) {
    return;
  }
  root.dataset.theme = next;
  notifyThemeChanged();
}
