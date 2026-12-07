import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { Events } from '@wailsio/runtime';
import App from './App.vue';
import './style.css';
import './assets/prism-theme.css';
import { platform } from './utils/platform';
import { applyTheme } from './utils/theme';
import { GetTheme } from '../bindings/burlwood/app';

document.documentElement.classList.add(`platform-${platform}`);

Events.On('burlwood:theme', (ev) => applyTheme(ev.data));

// The theme is set before mounting so a light theme doesn't flash dark first.
GetTheme()
  .then(applyTheme)
  .catch(() => applyTheme('dark'))
  .finally(() => createApp(App).use(createPinia()).mount('#app'));
