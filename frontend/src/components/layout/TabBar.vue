<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { shortcut } from '../../utils/platform';
import { shortenPath, splitForMiddleEllipsis } from '../../utils/tabLabels';
import { useReposStore } from '../../stores/repos';
import { useRepoPickerStore } from '../../stores/repoPicker';

const repos = useReposStore();
const picker = useRepoPickerStore();
const strip = ref<HTMLElement | null>(null);
const fadeStart = ref(false);
const fadeEnd = ref(false);

const FADE = 24;

function tabEl(index: number): HTMLElement | null {
  return strip.value?.querySelector<HTMLElement>(`#repo-tab-${index}`) ?? null;
}

function updateOverflow() {
  const el = strip.value;
  if (!el) {
    return;
  }
  fadeStart.value = el.scrollLeft > 1;
  fadeEnd.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}

function reveal(index: number) {
  const el = strip.value;
  const tab = tabEl(index)?.parentElement;
  if (!el || !tab) {
    return;
  }
  const left = tab.offsetLeft;
  const right = left + tab.offsetWidth;
  if (left - FADE < el.scrollLeft) {
    el.scrollLeft = Math.max(0, left - FADE);
  } else if (right + FADE > el.scrollLeft + el.clientWidth) {
    el.scrollLeft = right + FADE - el.clientWidth;
  }
  updateOverflow();
}

function onWheel(e: WheelEvent) {
  const el = strip.value;
  if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) {
    return;
  }
  e.preventDefault();
  el.scrollLeft += e.deltaY;
}

function focusTab(index: number) {
  tabEl(index)?.focus();
  reveal(index);
}

function close(index: number, fromKeyboard = false) {
  repos.closeTab(index);
  if (fromKeyboard) {
    nextTick(() => tabEl(repos.activeIndex)?.focus());
  }
}

function onTabKeydown(e: KeyboardEvent, index: number) {
  const count = repos.tabs.length;
  let next = -1;
  if (e.key === 'ArrowRight') {
    next = (index + 1) % count;
  } else if (e.key === 'ArrowLeft') {
    next = (index - 1 + count) % count;
  } else if (e.key === 'Home') {
    next = 0;
  } else if (e.key === 'End') {
    next = count - 1;
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    repos.setActive(index);
    return;
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    close(index, true);
    return;
  }
  if (next >= 0) {
    e.preventDefault();
    focusTab(next);
  }
}

function onAuxClick(e: MouseEvent, index: number) {
  if (e.button === 1) {
    e.preventDefault();
    close(index);
  }
}

function tabTitle(index: number): string {
  const path = shortenPath(repos.tabs[index].path);
  const last = index === repos.tabs.length - 1;
  const key = index < 8 ? String(index + 1) : last ? '9' : '';
  return key ? `${path} (${shortcut(key)})` : path;
}

watch(
  () => [repos.activeIndex, repos.tabs.length],
  () => nextTick(() => reveal(repos.activeIndex))
);

let resizeObserver: ResizeObserver | null = null;
onMounted(() => {
  resizeObserver = new ResizeObserver(() => reveal(repos.activeIndex));
  if (strip.value) {
    resizeObserver.observe(strip.value);
  }
  reveal(repos.activeIndex);
});
onUnmounted(() => resizeObserver?.disconnect());
</script>

<template>
  <div class="tab-bar">
    <div
      ref="strip"
      class="tab-strip"
      :class="{ 'fade-start': fadeStart, 'fade-end': fadeEnd }"
      role="tablist"
      aria-label="Open repositories"
      @scroll="updateOverflow"
      @wheel="onWheel"
    >
      <div
        v-for="(tab, i) in repos.tabs"
        :key="tab.path"
        class="tab"
        :class="{ active: repos.activeIndex === i }"
        role="presentation"
        @mousedown.middle.prevent
        @auxclick="onAuxClick($event, i)"
      >
        <div
          :id="`repo-tab-${i}`"
          class="tab-select"
          role="tab"
          :tabindex="repos.activeIndex === i ? 0 : -1"
          :aria-selected="repos.activeIndex === i"
          :aria-label="repos.tabHints[i] ? `${tab.name}, ${repos.tabHints[i]}` : tab.name"
          aria-controls="repo-panel"
          :aria-description="shortenPath(tab.path)"
          aria-keyshortcuts="Delete"
          :title="tabTitle(i)"
          @click="repos.setActive(i)"
          @keydown="onTabKeydown($event, i)"
        >
          <span class="tab-name">
            <span class="tab-name-head" :data-tail="splitForMiddleEllipsis(tab.name)[1]">{{
              splitForMiddleEllipsis(tab.name)[0]
            }}</span>
            <span class="tab-name-tail">{{ splitForMiddleEllipsis(tab.name)[1] }}</span>
          </span>
          <span v-if="repos.tabHints[i]" class="tab-hint">— {{ repos.tabHints[i] }}</span>
        </div>
        <!-- Hidden from VoiceOver and the tab order: Delete on the tab and ⌘W close it. -->
        <button
          class="tab-close"
          tabindex="-1"
          aria-hidden="true"
          :title="`Close tab (${shortcut('W')})`"
          @click="close(i)"
        >
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
            <path d="M1 1l6 6M7 1L1 7" stroke="currentColor" stroke-width="1.4" />
          </svg>
        </button>
      </div>
    </div>
    <button
      v-if="fadeStart || fadeEnd"
      class="tab-bar-btn"
      data-repo-picker-anchor
      title="Show all tabs"
      aria-label="Show all tabs"
      aria-haspopup="menu"
      :aria-expanded="picker.open"
      @click="picker.toggle($event.currentTarget as HTMLElement)"
    >
      <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true">
        <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" />
      </svg>
    </button>
    <button
      class="tab-bar-btn"
      data-repo-picker-anchor
      :title="`Open repository (${shortcut('O')})`"
      aria-label="Open repository"
      @click="picker.toggle($event.currentTarget as HTMLElement)"
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 0.5v9M0.5 5h9" stroke="currentColor" stroke-width="1.4" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.tab-bar {
  user-select: none;
  -webkit-user-select: none;
  display: flex;
  align-items: stretch;
  height: var(--tabbar-h);
  background: var(--surface-tabbar);
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.tab-strip {
  --fade-start: 0px;
  --fade-end: 0px;
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.tab-strip::-webkit-scrollbar {
  display: none;
}

.tab-strip.fade-start {
  --fade-start: 24px;
}

.tab-strip.fade-end {
  --fade-end: 24px;
}

.tab-strip.fade-start,
.tab-strip.fade-end {
  mask-image: linear-gradient(
    to right,
    transparent,
    black var(--fade-start),
    black calc(100% - var(--fade-end)),
    transparent
  );
}

/* Safari-style: tabs split the full width. A max width made the first tab line up with the
   sidebar and read as its heading. */
.tab {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 0;
  /* Narrower, a name keeps only two or three letters. */
  min-width: 112px;
  border-right: 1px solid var(--border);
  color: var(--text-tertiary);
  font-size: var(--text-body);
}

.tab:hover {
  color: var(--text-secondary);
}

.tab.active {
  background: var(--surface-base);
  color: var(--text-primary);
  margin-bottom: -1px;
}

.tab-select {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 calc(var(--space-5) + var(--space-1)) 0 var(--space-3);
  cursor: default;
  white-space: nowrap;
  container-type: inline-size;
}

.tab-name {
  display: flex;
  min-width: 0;
}

.tab.active .tab-name {
  font-weight: 600;
}

.tab-name-head {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-name-tail {
  flex-shrink: 0;
}

@container (max-width: 100px) {
  .tab-name-tail {
    display: none;
  }

  .tab-name-head::after {
    content: attr(data-tail);
  }
}

.tab-hint {
  min-width: 0;
  margin-left: var(--space-1);
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-tertiary);
}

.tab.active .tab-hint {
  color: var(--text-secondary);
}

.tab-close {
  position: absolute;
  right: var(--space-1);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  background: none;
  border: none;
  border-radius: 4px;
  color: var(--text-tertiary);
  cursor: default;
  visibility: hidden;
}

.tab:hover .tab-close,
.tab.active .tab-close,
.tab:focus-within .tab-close {
  visibility: visible;
}

.tab-close:hover {
  background: var(--surface-control);
  color: var(--text-primary);
}

.tab-bar-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  flex-shrink: 0;
  background: none;
  border: none;
  color: var(--text-tertiary);
  cursor: default;
}

.tab-bar-btn:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
}
</style>
