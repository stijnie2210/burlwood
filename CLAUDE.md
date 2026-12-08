# Burlwood — Development Reference

GitKraken replacement. Single-binary desktop app: **Wails v3** (Go backend + Vue 3 frontend, no HTTP server, direct Go↔Vue bindings via auto-generated TypeScript).

## Code style

Write no comments by default. Only add one when the WHY is non-obvious: a hidden constraint, a subtle invariant, a workaround for a specific bug, or behaviour that would surprise a reader. Never describe what the code does — well-named identifiers do that. No multi-line docstrings or block comments.

Always use braces for if statements — never single-line `if (x) return` or `if (x) doThing()`.

## Commands

```bash
wails3 dev                     # hot-reload dev build (regenerates TS bindings automatically)
wails3 task darwin:package     # production .app bundle → bin/Burlwood.app (wails3 build: just the binary)
wails3 generate bindings -clean=true -ts -i   # regenerate frontend/bindings only
go build ./...                 # Go-only compile check
go test ./internal/... && go vet ./internal/...

# in frontend/
npm test             # vitest
npm run e2e          # Playwright end-to-end tests against the real backend (see End-to-end tests)
npm run lint         # eslint
npm run build        # vue-tsc type-check + vite build
npx prettier --check src
```

CI (`.github/workflows/ci.yml`) runs all of the above on PRs to `main`, the e2e tests included (WebKit on Ubuntu; failures upload `frontend/test-results`); lint and format are non-blocking there.

After adding Go methods to `App` or new structs crossing the boundary, `wails3 dev` / `wails3 build` regenerates `frontend/bindings/` (commit it: CI's frontend checks use it). Never edit those files by hand.

Builds run through Taskfiles: `Taskfile.yml` and `build/{darwin,windows,linux}/Taskfile.yml`, trimmed from the `wails3 init` template. `build/config.yml` holds the product info that `wails3 task common:update:build-assets` renders into `build/darwin/Info*.plist` and `build/windows/`. macOS builds always add `-tags private_mac_apis`: without it the webview stays opaque and the sidebar loses its vibrancy. Linux builds use GTK 4 / WebKitGTK 6.0 (Wails' default; the `gtk3` tag goes away in v3.1).

App icon: `build/appicon.png` → `icons.icns` (macOS 12–25) and `icon.ico`. The adaptive macOS 26 icon (light, dark, tinted, clear) is `build/appicon.icon`, an Icon Composer file with SVG layers (grain, rings, graph, knots) cut from `assets/brand/burlwood-icon.svg` over a gradient fill. Dark mode follows Apple's dark icons, one bold mark on a near-black tile: the grain lines are hidden, the rings are wood-coloured and the knots heartwood. It compiles to the committed `build/darwin/Assets.car` with `wails3 task common:generate:icons:composer` (needs Xcode 26+, so it isn't part of the build); the bundle tasks add `CFBundleIconName` with `plutil`, since `update:build-assets` regenerates Info.plist without it.

## End-to-end tests

`frontend/e2e/*.e2e.ts` drive the real app: Go backend, system git, real repos. Wails' server mode (`go build -tags server`)
serves the app over HTTP with bindings and events working, without a window, and Playwright loads it in WebKit (the
engine closest to WKWebView). Global setup builds the frontend and `e2e/.server/burlwood-server` first;
`BURLWOOD_E2E_SKIP_BUILD=1` reuses the last build.

- `launch` returns once the first commit row is visible: until the session is restored the app resets the view and ignores shortcuts
- `e2e/harness.ts`: each test gets a `sandbox` (a temp `HOME`, so settings and git config never touch the machine's own)
  with git helpers for repos, commits and bare remotes, and `launch(repos)`, which writes `session.json` (those repos as
  tabs; auto-fetch off), starts the server on a free port and opens the page
- Assert on git afterwards (`sandbox.git`/`gitOk`), not only on the UI; failures attach a screenshot, trace and the
  server's output under `frontend/test-results/`
- Out of reach: native dialogs (Open…, Save patch) and macOS window chrome (vibrancy, traffic lights, menu bar)
- First run on a machine: `npx playwright install webkit`

## Architecture

### Git access
- **System `git`** for nearly everything, reads included: log, refs, diffs, status, staging, rebase, fetch/pull/push. Plain wrappers live in `internal/gitcli/`; parsing and multi-step logic in `internal/repo/`
- **go-git** only for `PlainOpen` in the `Manager` and the `FilePatch` types `buildHunks()` consumes
- `gitcli.Run` passes the user's login-shell `PATH` (`env.go`): macOS launches GUI apps with a bare `PATH`, so repo hooks wouldn't find Homebrew/nvm tools (skipped on Windows)
- Start git only through `gitcli.Run`/`RunWithInput`: they hide the console window on Windows

### Layers
```
app.go              ← thin Wails-bound coordinator; all methods call manager
internal/repo/      ← Manager (open repos map), business logic methods
internal/gitcli/    ← pure exec.Command wrappers; no business logic
internal/graph/     ← lane assignment algorithm (no external deps)
frontend/src/stores/     ← Pinia stores (one per domain)
frontend/src/components/ ← Vue components, grouped by feature
```

### Store rules
- Every Pinia store ends with the `acceptHMRUpdate` block; without it `wails3 dev` keeps running the old store logic after an edit.
- Loads that depend on the repo check `isActive(repoPath)` (from `stores/repos.ts`) before starting and after every await, so late results (auto-fetch, slow git calls) never touch another repo's view.

### Wails binding rules
- Every Go struct that crosses the boundary needs `json:"camelCase"` tags on every field
- Exported methods on `*App` in `app.go` are bound (it's the one registered service); keep `app.go` thin — real logic lives in `internal/repo/`. `main.go` builds the window and menu and hands them to `App.attach` for dialogs
- TypeScript imports: methods from `bindings/burlwood/app`, types as namespaces: `import type * as repo from '.../bindings/burlwood/internal/repo'`
- Go slices arrive as `T[] | null` (a nil slice encodes as `null`): default them with `?? []` where results come in
- Events: `Events.On(name, (ev) => …ev.data)` from `@wailsio/runtime`; Go emits with `app.Event.Emit`

## File Map

```
app.go                              All bound methods
internal/gitcli/
  runner.go                         Run() / RunWithEnv() / RunWithInput() — exec.Command wrapper
  env.go                            login-shell PATH for subprocesses (cached once)
  commit.go                         Commit (incl. amend)
  commits.go                        CheckoutRef, CreateBranchAt, RevertCommit, CherryPick, CreateTag, MoveTag, ResetBranch(mode)
  branches.go                       DeleteBranch, RenameBranch, SetUpstream/UnsetUpstream, Merge (--no-edit)
  worktree.go                       RemoveWorktree (optionally --force), PruneWorktrees
  stash.go                          ListStashes, Apply/Pop/Drop/RenameStash, Stash (--include-untracked per prefs)/StashPop, StashPushNamed, CreateBranch
  rebase.go                         StartRebase, ContinueRebase, AbortRebase
  staging.go                        StageFile, UnstageFile, StageFiles/UnstageFiles (one call, paths via stdin),
                                    ApplyPatch, ReverseApplyToWorkingTree, DiscardFile
  remote.go                         FetchAll / FetchRemote (--prune per prefs), Pull, PushTag/ForcePushTag, RemoteHasRef (ls-remote --exit-code), DeleteRemoteRef
                                    Pull's "ff" mode adds --no-rebase when neither pull.rebase nor pull.ff is set (merges a
                                    diverged branch instead of git's "Need to specify how to reconcile divergent branches")
  push.go                           PushBranch(branch, force): upstream from config or -u on the default remote;
                                    non-fast-forward → Rejected result (not an error), with RemoteHasNew when the remote has
                                    commits the branch never had (its reflog lacks the tracking tip), Rewrote when the remote
                                    still has commits the branch once pointed at (amend/rebase after pushing);
                                    force = --force-with-lease --force-if-includes
                                    (the bare lease is defeated by background auto-fetch)
  amend.go                          GetAmendInfo: full message (%B) + whether HEAD is already on its upstream
  fileops.go                        OpenInDefaultApp, ShowInFinder, OpenTerminal, OpenInEditor,
                                    StashFile, AppendToGitignore, GetFilePatch, DeleteWorkingFile
  open_darwin.go / _windows.go /    per-OS commands behind fileops: open, reveal, terminal
    _other.go                       (open / explorer.exe, wt or PowerShell / xdg-open, $TERMINAL)
  hidewindow_windows.go             git runs with CREATE_NO_WINDOW; without it every call opens a console window
  undo.go                           SnapshotWorkingFile/RestoreWorkingFile (discard undo via hash-object),
                                    HardResetWithUndo/UndoHardReset (stash create + previous HEAD)
internal/repo/
  manager.go                        Manager{map[string]*git.Repository}; Open/Close/Get
                                    RecentEntry → ~/Library/Application Support/burlwood/repos.json; ListRecentRepos drops repos that are gone
                                    and duplicates (on Windows a folder spelled with either slash or another case is one repo)
  prefs.go / session.go /           AppPrefs (editor, auto-fetch, prune on fetch, stash untracked, graph limit, diff context, date format, pull mode, theme),
    windowprefs.go                  open tabs + active tab, window frame — JSON files next to repos.json
  configdir.go                      configPath(): the settings folder; moves the pre-rename `gitgood` folder once;
                                    writeFileAtomic (prefs.json: Settings writes it on every change)
  branches.go                       ListBranches (for-each-ref), GetAheadBehind; BranchInfo.worktree names another
                                    worktree that has the branch checked out (%(worktreepath)), .upstream its tracked branch;
                                    DeleteBranch returns name/hash/upstream so RestoreBranch can undo it
  merge.go                          MergeBranch: outcome (up-to-date / fast-forward / merged) from HEAD before and after,
                                    not git's (translated) output; a conflict returns an error and leaves MERGE_HEAD
  remotes.go                        FetchRemote, PruneRemote (names from comparing refs before/after, not git's output)
  remote_branches.go                DeleteRemoteBranch (push --delete; a branch the remote no longer has only drops the stale
                                    remote-tracking ref), RestoreRemoteBranch pushes the old hash back for Undo
  worktrees.go                      ListWorktrees (git worktree list --porcelain): main first, isCurrent per repoPath
  tags.go                           ListTags: newest first, annotated tags peeled to their commit; DeleteTag (optionally
                                    from a remote too, remote first so a failure keeps the local tag), RestoreTag for Undo
  commits.go                        GetCommitGraph (git log --all --date-order + stashes + ref labels), GetCommitDiff
                                    buildHunks() — context lines from prefs.DiffContextLines
  diff.go                           GetStatus (git status --porcelain), GetWorkingDiff
                                    parseUnifiedDiff() — parses git diff output → []FileDiff
  checkout.go                       SwitchBranch: plain checkout; if local changes block it, stash → checkout → pop,
                                    returning the conflicted files when the pop conflicts. CheckoutRemoteBranch: origin/x
                                    switches to an existing local x (fast-forwarded when it tracks origin/x and is behind;
                                    otherwise the message says how x differs: ahead, diverged, or tracking something else),
                                    else creates a tracking branch
  pull.go                           PullBranch with autostash; a conflicted pull leaves the stash pending and
                                    SyncAutostash pops/drops it once the merge/rebase concludes (phase re-derived on restart)
  rebase.go                         IsInRebase, GetRebaseState (step/total), Start/Continue/AbortRebase;
                                    PreviewRebase counts pushed commits a rebase would rewrite; StartRebase reports up-to-date
  interactive_rebase.go             GetRebaseTodo (commit..HEAD, oldest first; refuses merges in the range), StartInteractiveRebase,
                                    UndoInteractiveRebase (reset --keep) — see Rebase flow
  file_history.go                   GetFileHistory (log --follow: each entry has the file's name in that commit),
                                    GetFileDiffAtCommit (that file only), GetBlame (porcelain → chunks per commit; rev ""
                                    blames the working tree)
  cherrypick.go                     CherryPick: outcome committed / staged / empty / conflict; an empty pick (changes
                                    already on the branch) is skipped instead of left in progress
  conflict.go                       GetMergeKind (merge / cherry-pick / revert), IsInMerge, GetMergeMessage,
                                    GetConflictContent, ResolveConflict, AbortMerge (the --abort for that kind)
  stash.go                          stash list/apply/pop/drop/rename
  staging.go                        StageHunk/UnstageHunk/DiscardHunk (accept patch string from frontend), UndoDiscard,
                                    DiscardFiles/UndoDiscards (Discard All: snapshots every file before touching any),
                                    FetchAll, Commit, GetAmendInfo; BuildHunkPatch (test reference for the TS version)
internal/appearance/
  appearance.go                     Resolve(pref, systemDark) → "light" | "dark"
  native_*.go                       ApplyToWindow: the native window's theme per OS (no-op on Windows and in server builds)
  watch_linux.go                    WatchSystem: the portal's color-scheme changes (Wails misses them under GTK 4)
internal/desktop/
  appimage.go                       Run as an AppImage on Linux ($APPIMAGE): writes ~/.local/share/applications/burlwood.desktop
                                    + icon, so GNOME on Wayland shows the icon; skipped when another entry already launches it.
                                    AppID is the GTK application id, which GTK 4 uses as the Wayland app id: keep
                                    StartupWMClass in both .desktop files equal to it, or the dock shows a generic icon
internal/graph/
  layout.go                         BuildGraph() — greedy lane assignment
                                    GraphRow{hash, column, colorIndex, edgesIn, edges, maxColumn}; colorIndex picks --lane-N
frontend/src/
  App.vue                           Root: ToolBar (title-bar row, v-model:view-mode) + TabBar (2+ repos only)
                                    + RepoPicker + resizable Sidebar + main panel; viewMode ref ('commits'|'staging')
  composables/
    useContextMenu.ts               clampMenuPosition(el, x, y), handleMenuKeydown (↑/↓/Esc), menuEventFor (Shift+F10)
    useDialog.ts                    Esc, initial focus, Tab trap and focus return for modals; makes #app inert while one
                                    is open (dialogs teleport to <body>), isDialogOpen() for the global shortcuts. WebKit's
                                    Tab skips buttons by default, so focus that leaves the dialog is sent back
    useLineBudget.ts                renders the first 2000 diff lines until "Show more"; hunk actions keep the full hunk
    usePush.ts                      pushWithFeedback: names the destination. Rejected after a rewrite → red "Force push (with
                                    lease)"; the remote has new commits → "Pull and push" (current branch; the lease would
                                    refuse a force push there, so none is offered); both → an explanation only (a pull would
                                    bring the old commits back, a force push drop theirs)
    useDetailWidth.ts               shared, localStorage-backed width of the detail / file-list panel
    useDiffLayout.ts                shared Unified|Split layout and Wrap toggle for every diff view (localStorage)
  utils/
    gitErrors.ts                    describeGitError: raw git stderr → sentence + next step (toast.error uses it; raw text under Details)
    conflicts.ts                    parseConflicts (see Conflict resolution flow)
    highlight.ts                    Prism tokens for a diff line as segments (text + nested token classes), cut at the
                                    changed-word range; never HTML strings
    imageUtils.ts                   isImageFile, imageDataUrl
    date.ts                         formatDate (relative | absolute, from prefs)
    diffRows.ts                     changedRanges (word-level change within a paired line), pairChanges, splitRows
    initials.ts                     author initials for the avatar circles
    folders.ts                      parentDir, orderByFolder (commit diffs are stored in folder order)
    platform.ts                     mac | windows | linux (sets :root.platform-*), shortcut() → ⌘F or Ctrl+F for UI hints,
                                    viewShortcut() → ⌥⌘1 / Ctrl+Shift+1 (⌘1–9 pick a tab; Ctrl+Alt is AltGr off macOS)
    tabLabels.ts                    pathHints (parent folder that tells same-named repos apart), splitForMiddleEllipsis,
                                    shortenPath (~)
    theme.ts                        themeVersion: bump it (notifyThemeChanged) when tokens change so the graph canvas repaints
  App.smoke.test.ts                 mounts the whole app on stubbed Wails bindings — catches setup-time crashes
  theme.contrast.test.ts            WCAG contrast of the colour tokens in both themes, read from style.css
  assets/labels.css                 ref/tag/stash label pills, rendered by graph/RefLabel.vue
  assets/fonts/                     Bricolage Grotesque subset for the welcome wordmark only (SIL OFL)
  stores/
    repos.ts                        tabs[], activeRepo, openRepo, pickAndOpen, closeTab; restoreSession (App shows a loading
                                    screen while `restoring`; drops only tabs whose repo is gone, see RepoGone in session.go)
    branches.ts                     local[], remote[], tags[], worktrees[], aheadBehind, lastFetchedAt — loaded on
                                    activeRepo change, focus and fetch (so worktrees made outside the app show up)
    commits.ts                      rows[], selectedHash, diff[], searchQuery — GetCommitGraph(prefs.commitGraphLimit), loads more on demand
    staging.ts                      files[], unstagedFiles, stagedFiles, diff[]; drafts: the commit message per repo (outside
                                    StagingView, so view and tab switches keep it; merge/amend prefills tracked to undo them);
                                    loadedRepo: which repo files/merge state belong to
                                    buildHunkPatch() — constructs patch string for git apply
    stash.ts                        stash list for the sidebar
    prefs.ts                        AppPrefs + Preferences modal open state; save() applies before writing, reverts on failure
    toast.ts                        toast queue (ToastStack); each toast has the repoPath it's about (the active repo by
                                    default): `visible` shows only the active repo's, others are parked with their timers held,
                                    a closed tab's are dropped, ⌘Z undoes only a visible one; the stack sits higher while the
                                    Working Tree is open (clear of Save & Stage); workingTreeHint: a "stopped on a conflict" toast that stays until
                                    the Working Tree opens (App.vue calls setWorkingTreeOpen), so it never covers Save & Stage
    logModal.ts                     title/content for LogViewerModal (full git output)
  components/
    layout/ToolBar.vue              Title-bar row (hidden-inset, --wails-draggable): repo button, current-branch chip,
                                    (menu bar and App.vue's ⌘ shortcuts reach Pull/Push/New Branch/Stash/Pop via the
                                    'burlwood:toolbar' event; main.go's buildMenu lists every shortcut but ⌘1–9 for tabs
                                    and the ⌘[ / ⌘] / ⌘⇧[ / ⌘⇧] aliases of Previous/Next Tab, which App.vue handles)
                                    Commits|Working Tree segmented control, git actions with a label under each icon
                                    (tooltips + aria-labels), Find commit field (⌘F via the 'burlwood:find' event), Settings.
                                    Narrow windows (min 960): the left side keeps a fixed 440px minimum (repo and branch
                                    names truncate first); ≤1100px the git actions drop their labels and Find is a
                                    magnifier that opens over the git buttons
    layout/TabBar.vue               Repo tabs; only rendered with 2+ repos. A real tablist: roving tabindex, ←/→/Home/End
                                    move focus, Enter opens, Delete closes; the × is out of the tab order; the workspace in
                                    App.vue is the tabpanel. Middle-click closes. Overflow scrolls (wheel too), fades the
                                    edges, keeps the active tab in view and shows a "Show all tabs" button (the picker).
                                    Names cut in the middle (a container query falls back to the end on narrow tabs);
                                    same-named repos get a parent-folder hint (repos.tabHints), also on the repo button
    layout/RepoPicker.vue           Open tabs (with ⌘n, 2+ tabs only) + Recent (minus open ones) + Open…; shared by the
                                    toolbar repo button and the tab bar's + and "Show all tabs" (stores/repoPicker.ts)
    layout/Sidebar.vue              Branches, worktrees (only with linked ones), remotes grouped per remote, tags, stashes
                                    (collapsible sections); arrow keys move between options with the same data-list —
                                    width set by App.vue via :style
    layout/PreferencesModal.vue     Settings (⌘,): every change saves at once, as in macOS; no Save/Cancel. The editor
                                    command saves on blur, Return, a preset or closing. A save error shows as a toast
    layout/LogViewerModal.vue       Full git output with Copy (stores/logModal.ts)
    layout/ToastStack.vue           Renders stores/toast.ts
    graph/CommitGraph.vue           @tanstack/vue-virtual virtualizer; canvas-per-row; resizable graph column
                                    (width in localStorage `burlwood:graph-width`); column headers, filter from
                                    commits.searchQuery, status bar (auto-fetch, last fetch, commit count)
    graph/CommitRow.vue             Single row: canvas + shortHash + RefLabels + subject + author initials
    graph/RefLabel.vue              One ref pill (HEAD check, branch, remote cloud, tag, stash)
    graph/CommitDetail.vue          Commit metadata (copy hash, parent links) + CommitFileList / FileDiffView
    graph/CommitFileList.vue        Changed files grouped by folder with A/M/D/R status and +/− totals
    graph/FileDiffView.vue          Diff of the selected file; resizable file list
    graph/InteractiveRebaseModal.vue  Editor for an interactive rebase (stores/interactiveRebase.ts, utils/rebasePlan.ts):
                                    action per commit, move up/down, reword field, force-push warning
    graph/CommitContextMenu.vue     Right-click menu for commits; self-clamps via clampMenuPosition in onMounted
    graph/graphRenderer.ts          drawGraphCell() — CELL_W=14, bezier curves for diagonals; the HEAD commit is
                                    drawn as the icon's knot (--brand-sapwood ring, --brand-heartwood core)
    history/FileHistoryModal.vue    File viewer (stores/fileHistory.ts): History tab (commits that touched the file + that
                                    commit's diff of it) and Blame tab; opened from FileDiffView's header and the Working
                                    Tree file menu; 'burlwood:show-commit' selects a commit in the graph
    staging/StagingView.vue         File list (unstaged/staged/conflicts) + merge banner + ConflictView/HunkSelector
                                    Arrow key navigation across all three file sections
                                    Right-click context menu (teleported); image preview for image file types
    staging/HunkSelector.vue        Per-hunk Stage/Unstage buttons around diff/DiffLines
    diff/DiffLines.vue              Shared diff renderer: unified or split, wrap, changed-word highlight
    diff/CodeLine.ts                Renders one highlighted line as elements (no v-html: file contents stay text)
    diff/DiffLayoutControls.vue     Unified|Split + Wrap controls (composables/useDiffLayout.ts)
    staging/ConflictView.vue        Conflict resolution: parse markers → per-conflict Accept Ours/Theirs
```

## Key Implementation Details

### Commit graph layout (`internal/graph/layout.go`)
Greedy topological walk. Each commit finds/creates its lane column. When first parent is already in another lane (merge convergence), current lane is freed and a diagonal edge is drawn. Second pass: `rows[i].EdgesIn = rows[i-1].Edges` so canvas-per-row rendering works in virtual scroll context.

### Virtual scroll (`CommitGraph.vue`)
Uses `useVirtualizer(computed(() => ({ count, getScrollElement, estimateSize, overscan })))` — the entire options object must be wrapped in `computed()`, not just `count`. Uses `item.index` for `:key`, not `item.key`.

### Hunk staging flow
1. `GetWorkingDiff(repoPath, path, staged)` → `[]FileDiff`
2. User clicks "Stage Hunk" — frontend calls `buildHunkPatch(path, hunk)` in `stores/staging.ts`
3. `StageHunk(repoPath, patchString)` → `git apply --cached`
4. For unstage: `UnstageHunk` → `git apply --cached --reverse`
5. Discard Hunk (unstaged, tracked files only): `DiscardHunk` snapshots the file like Discard does, then `git apply --reverse` on the working tree; the Undo toast restores the snapshot via `UndoDiscard`
Frontend builds the patch (not backend) so the applied patch exactly matches what the user saw.

### Unified diff parsing (`internal/repo/diff.go`)
`parseUnifiedDiff()` handles: `diff --git` headers, `rename from` / `rename to` (a pure rename has no ---/+++ lines), `--- /dev/null` / `+++ /dev/null` (new/deleted files), `Binary files` lines, `\ No newline at end of file` (sets `noNewline` on the line before; both patch builders write the marker back, or a hunk at a file's end won't apply), hunk headers `@@ -n,m +n,m @@`. Untracked files use `git diff --no-index /dev/null <path>` (exit code 1 = differences found, not an error).

### Resizable panels
`makeResizer(width: Ref<number>, min, max, direction)` in `App.vue` — returns a mousedown handler. Direction `'right'` = delta is +x; `'left'` = delta is −x (for right-edge panels). Each component that needs local resize (e.g. `StagingView`) defines its own inline version.

### Fonts
macOS system fonts via tokens in `style.css`: `var(--font-ui)` (SF Pro, set on `body`) and `var(--font-mono)` (SF Mono → Menlo) for hashes, paths and diffs. Never use bare `monospace` — WKWebView maps it to Courier. Base text is left-aligned; centre explicitly where intended.

Four text sizes, as tokens: `--text-meta` 11 (labels, hashes, line numbers), `--text-row` 12 (list rows, menus, code), `--text-body` 13 (buttons, inputs, messages), `--text-title` 15 (modal titles). Only exceptions: the welcome wordmark (44px, Bricolage Grotesque subset in `assets/fonts/`, used nowhere else) and glyph icons (16px).

### Color theme
All colours are semantic tokens in `style.css`; never hard-code hex in components. Neutral macOS-style greys, colour only where it means something:
- Surfaces: `--surface-sunken` (diffs) → `-base` (canvas) → `-raised` (bars in panels) → `-chrome` (sidebar, toolbar) / `-tabbar` (repo tab strip) → `-overlay` (menus, modals, toasts); plus `-field`, `-control`, `-hover`, `-selected`
- Text: `--text-primary` / `-secondary` / `-tertiary` (all ≥4.5:1 on every surface), `--text-on-accent`. `theme.contrast.test.ts` reads both token sets from `style.css` and checks text, git-meaning and syntax colours (4.5:1) and lanes (3:1); run it after any colour change
- Accent: derived from the macOS accent colour (`--accent-system` = `-apple-system-control-accent`, blue fallback): `--accent-fill` for primary buttons and menu hover, `--accent-text`, `--focus-ring`; `html.window-inactive` greys the selection
- Window is translucent (Mac options in main.go); the webview background is transparent, so every area except the sidebar (`--surface-sidebar`) must paint its own background. Other platforms have no vibrancy: `:root:not(.platform-mac)` makes the sidebar opaque and drops the traffic-light inset (`utils/platform.ts` sets the class). Controls use `cursor: default`, never `pointer`
- Git meaning: `--add` / `--del` (+ `-fg`, `-line-bg`), `--modified`, `--untracked`, `--ours` / `--theirs`, `--tag`, `--stash`; `--danger*` and `--warning*` for destructive and in-progress states
- Graph lanes are `--lane-0…6` (muted, clear of the add/del hues); `internal/graph/layout.go` only hands out the index. The canvas caches resolved tokens until `themeVersion` (`utils/theme.ts`) changes
- Syntax: `--syntax-*`, used by `assets/prism-theme.css`, after Xcode's Default (Dark) and (Light). Also `--scrim` (modal backdrops), `--shadow-control`, `--toast-action*`
- Themes: `:root` holds the dark tokens, `:root[data-theme='light']` overrides them (plus light versions of the accent `@supports` block, `window-inactive` and the non-Mac sidebar). No component may hold a colour literal
- Settings › Appearance (`AppPrefs.theme`: system | light | dark; default system). Go resolves it (`internal/appearance`, `App.GetTheme`), sets the native window and emits `burlwood:theme` ("light" | "dark") on a pref change, a system change and `WindowRuntimeReady`; `main.ts` applies it before mounting (`utils/theme.ts` `applyTheme`)
- Native window per OS (`internal/appearance/native_*.go`), right at every launch: macOS sets the NSWindow appearance (nil = system; it also picks the sidebar's vibrancy material) and follows live. Linux sets GTK's `gtk-interface-color-scheme` when GTK has it (checked at runtime: release builds use older GTK headers; DEFAULT under System, so GTK follows the desktop) and `prefer-dark` for an explicit choice; on COSMIC (GTK 4.22) an explicit choice against the desktop's theme doesn't reach the title bar at all. Windows does nothing at runtime: Wails paints the menu bar itself and only themes it when the window is created (`WindowsWindow.Theme`). Settings says how per platform; the content always switches at once
- Linux: Wails' GTK 4 build never fires `ThemeChanged`, so `appearance.WatchSystem` listens to the portal's `SettingChanged` itself (godbus)

### Conflict resolution flow (`internal/repo/conflict.go`)
`GetMergeKind()` checks for `MERGE_HEAD` / `CHERRY_PICK_HEAD` / `REVERT_HEAD` (`IsInMerge()` is any of them); the Working Tree banner and Abort name the operation, and `AbortMerge()` runs its own `--abort`. `GetConflictContent()` calls `git show :1:/:2:/:3:` for base/ours/theirs plus reads the working file (with markers). `ResolveConflict()` writes the file and stages it.
Frontend parses markers with `utils/conflicts.ts` (`parseConflicts`, unit-tested) into context + conflict chunks; diff3/zdiff3 `|||||||` sections become a read-only base, never part of "ours". Save & Stage refuses output that still contains `<<<<<<<`/`|||||||`/`>>>>>>>`. Each conflict chunk has Accept Ours / Accept Theirs buttons. "Save & Stage" assembles accepted chunks and calls `ResolveConflict`. Merge message auto-fills commit summary when `isInMerge` becomes true.

### Rebase flow (`internal/gitcli/rebase.go` + `internal/repo/rebase.go`)
`StartRebase(onto)` → `git rebase <onto>`. `ContinueRebase()` → `git rebase --continue`. `AbortRebase()` → `git rebase --abort`. `GetRebaseState()` reads step/total from the rebase dir for the Working Tree rebase banner; mid-rebase conflicts reuse ConflictView.

Interactive rebase ("Interactive rebase from here…" in the commit menu): the modal builds a plan of pick / reword / squash / fixup / drop steps. `StartInteractiveRebase` validates it against the real range, writes a todo list to `<git dir>/burlwood-rebase/` and runs `git rebase -i --autostash` with `GIT_SEQUENCE_EDITOR=cp '<todo>'` and `GIT_EDITOR=true`, so no editor opens. Reword is a `pick` plus `exec git commit --amend -F <file>`. A conflict stops as an ordinary rebase (banner, Continue, Abort); a finished one offers Undo.

### Context menu pattern
All context menus are teleported to `<body>` to escape overflow clipping. Position clamping is shared via `composables/useContextMenu.ts`:
- `Sidebar.vue` / `StagingView.vue`: set position on open, then `await nextTick()` + `clampMenuPosition(getElementById(...), x, y)` to update
- `CommitContextMenu.vue`: self-contained component; clamps in `onMounted` using a `menuEl` ref
- `RepoPicker.vue`: clamps the same way when it opens
- Multi-mode menus use a `mode` ref (`'default' | 'ignore' | 'confirm-delete'` etc.) to render different states inside the same positioned div — avoids closing/reopening for confirmation flows
- Global `.ctx-menu` / `.ctx-menu-item` / `.ctx-menu-divider` styles live in an unscoped `<style>` block in `Sidebar.vue`

### Branch context menu (`Sidebar.vue` + `internal/gitcli/branches.go`)
- **Check out**: local branches switch; on a remote branch the label says what happens ("Check out x" when a local x
  exists, else "Check out as new local branch") → `CheckoutRemoteBranch`
- **Delete…**: confirm (Cancel focused), `git branch -d`; when it isn't merged, a force-delete step (Keep branch focused)
  naming the base git checked (the upstream, else the current branch). Both end in an Undo toast (`RestoreBranch`)
- **Delete from <remote>…** (remote branches only): confirm (Cancel focused), `DeleteRemoteBranch`; Undo pushes it back
- **Rename…**: `git branch -m <old> <new>`; a failure keeps the menu open with the error under the field
- **Copy name**: `navigator.clipboard.writeText()`
- **Push**: `pushWithFeedback` (`composables/usePush.ts`) → `PushBranch` in `internal/gitcli/push.go`
- **Set / Change upstream…** (local only): `upstream` mode lists remote branches (same name first) behind a filter
  input; `git branch --set-upstream-to`, or Stop tracking (`--unset-upstream`)
- **Merge into <current>**: `MergeBranch`; disabled while a merge or rebase is in progress. A conflict leaves the
  merge in progress, so the Working Tree's merge banner, ConflictView and MERGE_MSG summary take over
- **Rebase <current> onto X**: hidden on the current branch; `PreviewRebase` first, and a `confirm-rebase` step when it
  would rewrite commits already on the upstream (Cancel focused); then `StartRebase`
- Unavailable items (Merge/Rebase mid-merge or rebase, Delete on the current or a worktree's branch) use `aria-disabled`,
  stay reachable by arrow keys and show their reason as a second line. The menu is `role="menu"` named by its header;
  input and confirm modes switch it to `role="dialog"` described by their text (`#branch-menu-desc`).
  `keepFocusInMenu` focuses a `[data-autofocus]` button first: put it on the safe button of a destructive step

The stash section of the sidebar has its own menu: Apply, Pop, Rename, Drop.

Right-clicking a remote's group header: Fetch <remote>, Remove branches deleted on <remote> (`git remote prune`).

The tag menu: Push to origin, Copy tag name, Delete… (confirm, Cancel focused; "Also delete it from origin" when
origin exists, off by default). Undo restores the local tag, annotated ones with their message.

### Worktrees (`Sidebar.vue` + `internal/repo/worktrees.go`)
A worktree opens as an ordinary repo tab (`repos.openRepo(path)`); everything else already works there because git does.
Git won't check out or delete a branch that another worktree has checked out, so such a branch shows that worktree's
name, double-click opens the worktree instead of switching, and Delete is disabled. The worktree menu: Open, Show in
Finder, Open in Terminal, Open in editor, Copy path, Remove (confirm; `confirm-force-remove` when it has changes;
closes its tab). Remove is disabled for the main worktree, the one you're in and locked ones. A missing folder
(`prunable`) offers Prune instead.

### Commit context menu (`CommitContextMenu.vue` + `internal/gitcli/commits.go`)
Copy short/full SHA, Copy commit message (`GetCommitMessage`, %B), Checkout, Create branch here (`checkout -b <name> <hash>`), Create tag (then optionally push it), Move tag, Push/Force-push tag, Delete tag (hands over to the sidebar's confirmation via the 'burlwood:delete-tag' event), Revert (confirm mode), Interactive rebase from here… (opens the modal), Cherry-pick (commit or stage; unavailable on merge commits, the current commit and mid-merge/rebase; hidden on stashes), Reset branch soft/mixed, hard reset via `HardResetBranch` (undoable with `UndoHardReset`), Copy hash. Name inputs and confirmations are `mode` states (`'branch'`, `'tag'`, `'move-tag'`, `'revert-confirm'`, `'cherry-pick-confirm'`, `'tag-created'`).

### Working tree file context menu (`StagingView.vue` + `internal/gitcli/fileops.go`)
Right-click on any file item (conflicts, unstaged, staged). Items are contextual per section:
- **Unstaged**: Stage, Discard, Ignore (submenu: file/ext/folder → AppendToGitignore), Stash file, Open in default app, Show in Finder, Open in editor, Copy path, Save patch (runtime.SaveFileDialog), Delete (confirm-delete mode)
- **Staged**: Unstage, then common items
- **Conflict**: common items only
`OpenInEditor` uses the editor from Preferences, then `$VISUAL`, then `$EDITOR`, and falls back to `open`.
`SavePatchFile` tries `git diff --`, then `git diff --cached --`, then `--no-index /dev/null` for untracked files.

### Image preview (`StagingView.vue` + `app.go`)
`GetFileBase64(repoPath, filePath)` reads the file and returns base64 (`GetFileAtCommitBase64` for commit diffs). Frontend detects image extensions (png, jpg, jpeg, gif, webp, svg, bmp, ico, tiff, avif) via `isImageFile()` in `utils/imageUtils.ts`, builds a `data:<mime>;base64,<b64>` src, and shows `<img>` instead of HunkSelector. Watches `[selectedPath, selectedMode]` to reload.

### Arrow key navigation (`StagingView.vue`)
`navigableFiles` computed flattens conflicts → unstaged → staged into a single list. Document-level `keydown` handler (added in `onMounted`, removed in `onUnmounted`) calls `navigateTo(±1)`, skipping events when `e.target` is an input or textarea. After selection, `scrollIntoView({ block: 'nearest' })` runs in `nextTick`.

## Open Work

- HTTPS auth via go-keyring for push/pull on private repos (SSH agent already works)
- A commit selected outside the loaded rows (a parent past the commit limit, an old tag, or one hidden by Find) shows
  only its files: CommitDetail has no row for its hash, subject and parent links
- Changed-word highlight (`utils/diffRows.ts`) works on UTF-16 units and ASCII word characters: an emoji can split
- Copy hash gives no feedback when the clipboard write fails; select-by-hash and copy-hash each exist twice
  (CommitGraph/CommitDetail, Sidebar selectTag/selectStash)
- ListTags peels nested annotated tags one level only, and a tag that shares a branch's name shows as `tags/<name>`
- Windows under System: when the OS switches to dark while Burlwood runs, Wails leaves the menu bar's items drawn in dark text until each is hovered (a missing redraw in Wails, not ours)
