<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { usePrefsStore } from '../../stores/prefs';
import { useToastStore } from '../../stores/toast';
import { useDialog } from '../../composables/useDialog';
import type { AppPrefs } from '../../stores/prefs';
import { platform } from '../../utils/platform';

const prefs = usePrefsStore();
const toast = useToastStore();
const current = computed(() => prefs.prefs);

const THEME_OPTIONS = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

const DATE_OPTIONS = [
  { label: 'Relative', value: 'relative', example: '3d ago' },
  { label: 'Absolute', value: 'absolute', example: '17 Jun' },
];

const EDITOR_PRESETS = [
  { label: 'VS Code', cmd: 'code' },
  { label: 'Cursor', cmd: 'cursor' },
  { label: 'Zed', cmd: 'zed' },
  { label: 'Sublime', cmd: 'subl' },
  { label: 'Vim', cmd: 'vim' },
];

const INTERVAL_OPTIONS = [
  { label: '30 seconds', value: 30 },
  { label: '1 minute', value: 60 },
  { label: '5 minutes', value: 300 },
  { label: '15 minutes', value: 900 },
  { label: '30 minutes', value: 1800 },
];

const LIMIT_OPTIONS = [500, 1000, 2000, 5000, 10000];
const CONTEXT_OPTIONS = [1, 2, 3, 5, 10];

const themeHint = computed(() => {
  if (platform === 'windows') {
    return 'The title bar and menus switch the next time Burlwood starts.';
  }
  if (platform === 'linux') {
    return "The title bar and menus may keep your desktop's colours.";
  }
  return '';
});

const dateExample = computed(
  () => DATE_OPTIONS.find((o) => o.value === current.value.dateFormat)?.example ?? ''
);

// Every setting applies as it changes, as in macOS' own Settings: there is nothing to save or cancel.
async function update<K extends keyof AppPrefs>(key: K, value: AppPrefs[K]) {
  if (prefs.prefs[key] === value) {
    return;
  }
  try {
    await prefs.save({ [key]: value } as Partial<AppPrefs>);
  } catch (e) {
    toast.error(e);
  }
}

function checked(e: Event): boolean {
  return (e.target as HTMLInputElement).checked;
}

function selectedNumber(e: Event): number {
  return Number((e.target as HTMLSelectElement).value);
}

// The command is typed, so it is kept locally and stored on blur, Return, a preset or closing.
const editorDraft = ref(prefs.prefs.editor);
watch(
  () => prefs.modalOpen,
  (open) => {
    if (open) {
      editorDraft.value = prefs.prefs.editor;
    }
  }
);

function commitEditor() {
  update('editor', editorDraft.value.trim());
}

function pickPreset(cmd: string) {
  editorDraft.value = cmd;
  commitEditor();
}

function close() {
  commitEditor();
  prefs.closeModal();
}

const panelRef = ref<HTMLElement | null>(null);
const { onKeydown } = useDialog(() => prefs.modalOpen, panelRef, close);
</script>

<template>
  <Teleport to="body">
    <div v-if="prefs.modalOpen" class="prefs-overlay" @click.self="close">
      <div
        ref="panelRef"
        class="prefs-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prefs-title"
        tabindex="-1"
        @keydown="onKeydown"
      >
        <header class="prefs-header">
          <h2 id="prefs-title" class="prefs-title">Settings</h2>
          <button
            class="prefs-close"
            aria-label="Close settings"
            title="Close (Esc)"
            @click="close"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path
                d="M1.5 1.5l7 7M8.5 1.5l-7 7"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </header>

        <div class="prefs-body">
          <section class="prefs-section" aria-labelledby="prefs-appearance">
            <h3 id="prefs-appearance" class="prefs-section-title">Appearance</h3>

            <div class="prefs-row">
              <span id="prefs-theme-label" class="prefs-label">Theme</span>
              <div class="segmented" role="radiogroup" aria-labelledby="prefs-theme-label">
                <label v-for="t in THEME_OPTIONS" :key="t.value" class="segment">
                  <input
                    type="radio"
                    name="prefs-theme"
                    :value="t.value"
                    :checked="current.theme === t.value"
                    @change="update('theme', t.value)"
                  />
                  <span>{{ t.label }}</span>
                </label>
              </div>
            </div>
            <p v-if="themeHint" class="prefs-hint">{{ themeHint }}</p>

            <div class="prefs-row">
              <span id="prefs-date-label" class="prefs-label">Dates</span>
              <div
                class="segmented"
                role="radiogroup"
                aria-labelledby="prefs-date-label"
                aria-describedby="prefs-date-example"
              >
                <label v-for="d in DATE_OPTIONS" :key="d.value" class="segment">
                  <input
                    type="radio"
                    name="prefs-date"
                    :value="d.value"
                    :checked="current.dateFormat === d.value"
                    @change="update('dateFormat', d.value)"
                  />
                  <span>{{ d.label }}</span>
                </label>
              </div>
            </div>
            <p id="prefs-date-example" class="prefs-hint">Shown as {{ dateExample }}</p>
          </section>

          <section class="prefs-section" aria-labelledby="prefs-editor-title">
            <h3 id="prefs-editor-title" class="prefs-section-title">Editor</h3>

            <label class="prefs-label prefs-label--stacked" for="prefs-editor"
              >Open files with</label
            >
            <input
              id="prefs-editor"
              v-model="editorDraft"
              class="prefs-input"
              placeholder="e.g. code"
              spellcheck="false"
              autocomplete="off"
              aria-describedby="prefs-editor-hint"
              @change="commitEditor"
            />
            <div class="editor-presets" role="group" aria-label="Common editors">
              <button
                v-for="p in EDITOR_PRESETS"
                :key="p.cmd"
                type="button"
                class="preset-btn"
                :aria-pressed="editorDraft === p.cmd"
                @click="pickPreset(p.cmd)"
              >
                {{ p.label }}
              </button>
            </div>
            <p id="prefs-editor-hint" class="prefs-hint prefs-hint--start">
              A command on your PATH. Left empty, Burlwood uses $VISUAL or $EDITOR.
            </p>
          </section>

          <section class="prefs-section" aria-labelledby="prefs-fetch-title">
            <h3 id="prefs-fetch-title" class="prefs-section-title">Fetch</h3>

            <label class="prefs-row">
              <span class="prefs-label">Fetch in the background</span>
              <span class="toggle">
                <input
                  type="checkbox"
                  :checked="current.autoFetchEnabled"
                  @change="update('autoFetchEnabled', checked($event))"
                />
                <span class="toggle-track"><span class="toggle-thumb" /></span>
              </span>
            </label>

            <div
              class="prefs-row prefs-row--nested"
              :class="{ 'prefs-row--off': !current.autoFetchEnabled }"
            >
              <label class="prefs-label" for="prefs-interval">Every</label>
              <span class="select">
                <select
                  id="prefs-interval"
                  :value="current.autoFetchIntervalSecs"
                  :disabled="!current.autoFetchEnabled"
                  @change="update('autoFetchIntervalSecs', selectedNumber($event))"
                >
                  <option v-for="opt in INTERVAL_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
              </span>
            </div>

            <label class="prefs-row">
              <span class="prefs-label">Remove branches deleted on the remote</span>
              <span class="toggle">
                <input
                  type="checkbox"
                  :checked="current.pruneOnFetch"
                  @change="update('pruneOnFetch', checked($event))"
                />
                <span class="toggle-track"><span class="toggle-thumb" /></span>
              </span>
            </label>
          </section>

          <section class="prefs-section" aria-labelledby="prefs-stash-title">
            <h3 id="prefs-stash-title" class="prefs-section-title">Stash</h3>

            <label class="prefs-row">
              <span class="prefs-label">Include untracked files</span>
              <span class="toggle">
                <input
                  type="checkbox"
                  aria-label="Include untracked files when stashing"
                  :checked="current.stashIncludeUntracked"
                  @change="update('stashIncludeUntracked', checked($event))"
                />
                <span class="toggle-track"><span class="toggle-thumb" /></span>
              </span>
            </label>
          </section>

          <section class="prefs-section" aria-labelledby="prefs-history-title">
            <h3 id="prefs-history-title" class="prefs-section-title">History and diffs</h3>

            <div class="prefs-row">
              <label class="prefs-label" for="prefs-limit">Commits loaded at first</label>
              <span class="select">
                <select
                  id="prefs-limit"
                  :value="current.commitGraphLimit"
                  @change="update('commitGraphLimit', selectedNumber($event))"
                >
                  <option v-for="n in LIMIT_OPTIONS" :key="n" :value="n">
                    {{ n.toLocaleString() }}
                  </option>
                </select>
              </span>
            </div>

            <div class="prefs-row">
              <label class="prefs-label" for="prefs-context">Lines of context in diffs</label>
              <span class="select">
                <select
                  id="prefs-context"
                  :value="current.diffContextLines"
                  @change="update('diffContextLines', selectedNumber($event))"
                >
                  <option v-for="n in CONTEXT_OPTIONS" :key="n" :value="n">{{ n }}</option>
                </select>
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.prefs-overlay {
  position: fixed;
  inset: 0;
  background: var(--scrim);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.prefs-panel {
  background: var(--surface-overlay);
  border: 1px solid var(--border);
  border-radius: 10px;
  width: 480px;
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-modal);
}

.prefs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-5);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.prefs-title {
  margin: 0;
  font-size: var(--text-title);
  font-weight: 600;
  color: var(--text-primary);
}

.prefs-close {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 5px;
  color: var(--text-tertiary);
  cursor: default;
}
.prefs-close:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.prefs-body {
  overflow-y: auto;
  flex: 1;
}

.prefs-section {
  padding: var(--space-3) var(--space-5) var(--space-4);
  border-bottom: 1px solid var(--border);
}
.prefs-section:last-child {
  border-bottom: none;
}

.prefs-section-title {
  margin: 0 0 var(--space-1);
  font-size: var(--text-meta);
  font-weight: 600;
  color: var(--text-tertiary);
}

/* Label left, control right; a toggle row is one <label>, so clicking its text flips it. */
.prefs-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 28px;
  gap: var(--space-4);
  cursor: default;
}
.prefs-row + .prefs-row {
  margin-top: var(--space-1);
}
.prefs-row--nested {
  padding-left: var(--space-4);
}
.prefs-row--off .prefs-label {
  color: var(--text-tertiary);
}

.prefs-label {
  font-size: var(--text-body);
  color: var(--text-primary);
}
.prefs-label--stacked {
  display: block;
  margin-bottom: var(--space-2);
}

.prefs-hint {
  margin: 2px 0 var(--space-1);
  font-size: var(--text-meta);
  color: var(--text-tertiary);
  text-align: right;
}
.prefs-hint--start {
  margin-top: var(--space-2);
  text-align: left;
}

/* Segmented control: real radio inputs, so arrow keys and VoiceOver treat it as one choice. */
.segmented {
  display: flex;
  padding: 2px;
  gap: 2px;
  background: var(--surface-sunken);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
}
.segment {
  position: relative;
}
.segment input {
  position: absolute;
  inset: 0;
  opacity: 0;
  margin: 0;
}
.segment span {
  display: block;
  min-width: 52px;
  height: 22px;
  padding: 0 var(--space-3);
  border-radius: 4px;
  font-size: var(--text-body);
  line-height: 22px;
  text-align: center;
  color: var(--text-secondary);
}
.segment:hover input:not(:checked) + span {
  color: var(--text-primary);
}
.segment input:checked + span {
  background: var(--surface-control-hover);
  color: var(--text-primary);
  box-shadow: var(--shadow-control);
}
.segment input:focus-visible + span {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}

.prefs-input {
  width: 100%;
  height: 28px;
  box-sizing: border-box;
  background: var(--surface-field);
  border: 1px solid var(--border);
  border-radius: 5px;
  color: var(--text-primary);
  font-size: var(--text-row);
  font-family: var(--font-mono);
  padding: 0 var(--space-2);
  outline: none;
}
.prefs-input:focus {
  border-color: var(--focus-ring);
}
.prefs-input::placeholder {
  color: var(--text-tertiary);
}

/* A pop-up button, as macOS draws one; the chevron is a mask so it takes a token colour. */
.select {
  position: relative;
  display: inline-flex;
}
.select::after {
  content: '';
  position: absolute;
  right: 9px;
  top: 50%;
  width: 10px;
  height: 10px;
  margin-top: -5px;
  background-color: var(--text-secondary);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 3.5l3 3 3-3' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
    center / contain no-repeat;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 3.5l3 3 3-3' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
    center / contain no-repeat;
  pointer-events: none;
}
.select select {
  appearance: none;
  -webkit-appearance: none;
  height: 24px;
  min-width: 132px;
  padding: 0 28px 0 var(--space-2);
  background: var(--surface-control);
  border: 1px solid var(--border);
  border-radius: 5px;
  color: var(--text-primary);
  font-size: var(--text-body);
  outline: none;
  cursor: default;
}
.select select:hover:not(:disabled) {
  background: var(--surface-control-hover);
}
.select select:focus-visible {
  border-color: var(--focus-ring);
}
.select select:disabled {
  color: var(--text-tertiary);
}
.select:has(select:disabled)::after {
  background-color: var(--text-tertiary);
}

.editor-presets {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: var(--space-2);
}

.preset-btn {
  padding: 2px 10px;
  background: transparent;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-secondary);
  font-size: var(--text-row);
  cursor: default;
  transition:
    color 0.1s,
    border-color 0.1s;
}
.preset-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}
.preset-btn[aria-pressed='true'] {
  border-color: var(--accent-border);
  color: var(--accent-text);
  background: var(--accent-soft);
}

.toggle {
  display: inline-flex;
  position: relative;
  flex-shrink: 0;
}
.toggle input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.toggle-track {
  width: 34px;
  height: 18px;
  background: var(--surface-control);
  border: 1px solid var(--border);
  border-radius: 9px;
  position: relative;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.toggle input:focus-visible + .toggle-track {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.toggle input:checked + .toggle-track {
  background: var(--accent-fill);
  border-color: var(--accent-fill);
}
.toggle-thumb {
  position: absolute;
  width: 12px;
  height: 12px;
  background: var(--text-on-accent);
  box-shadow: var(--shadow-control);
  border-radius: 50%;
  top: 2px;
  left: 2px;
  transition: left 0.15s;
}
.toggle input:checked + .toggle-track .toggle-thumb {
  left: 18px;
}

@media (prefers-reduced-motion: reduce) {
  .toggle-track,
  .toggle-thumb,
  .preset-btn {
    transition: none;
  }
}
</style>
