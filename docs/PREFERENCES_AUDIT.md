# Flow-IDE Preferences Audit

Audit of `components/settings/`, `store/useSettingsStore.ts`, and `lib/settings/settingsApplier.ts` against actual consumers across `app/`, `components/`, `lib/`, and `store/`.

## Summary

| Category | Total | Wired | Partially Wired | Not Wired / Broken | Placeholder |
| --- | :---: | :---: | :---: | :---: | :---: |
| Preferences Modal | 1 | 1 | 0 | 0 | 0 |
| General | 5 | 3 | 0 | 2 | 0 |
| Appearance | 5 | 4 | 1 | 0 | 0 |
| Editor | 7 | 2 | 0 | 5 | 0 (+1 Coming Soon, 1 Active) |
| Canvas | 9 | 5 | 0 | 4 | 0 |
| Compiler | 6 | 1 | 0 | 5 | 0 (+1 Coming Soon) |
| Simulation | 5 | 4 | 0 | 1 | 0 (+2 Coming Soon) |
| Keybindings | 1 | 0 | 0 | 1 (read-only list) | 0 (+1 Coming Soon) |
| Extensions | 3 | 0 | 0 | 0 | 3 (+1 Coming Soon) |
| About | 2 | 0 | 0 | 0 | 2 |

---

## Detailed Findings

### 1. Preferences Modal (`components/settings/PreferencesModal.tsx`)
- **Global Search Bar (`searchQuery`)** — **Wired**
  - `SettingsCard.tsx` now filters cards case-insensitively by `title`, `description`, and `badge`.
  - `SettingsSection.tsx` + `app/globals.css` hide empty sections while searching (`.settings-section-searching:not(:has([data-settings-card]))`).

### 2. General (`components/settings/categories/GeneralSettings.tsx`)
- **Wired**
  - `startupWorkspace` — read in `app/page.tsx` (lines 21, 45, 48).
  - `confirmUnsaved` — read in `app/editor/page.tsx` (line 64) and `components/editor/WorkspaceTabBar.tsx` (line 171).
  - `recentLimit` — wired in `components/editor/SplashScreen.tsx` for both saving and displaying `fp_project_history`.
  - YAML Import / Export (`exportYamlSettings`, `importYamlSettings`) and `resetCategory('general')` work inside `store/useSettingsStore.ts`.
- **Not Wired**
  - `autoSave` (and `autoSaveIntervalMs` in `lib/settings/defaultSettings.ts`) — not read anywhere outside settings.
  - `checkForUpdates` — not read anywhere outside settings.

### 3. Appearance (`components/settings/categories/AppearanceSettings.tsx`)
- **Wired** (via `lib/settings/settingsApplier.ts`)
  - `theme` — `dark`/`light` work via `data-theme`, and `system` now subscribes to OS `matchMedia('(prefers-color-scheme: dark)')` change events.
  - `accentColor` — updates CSS variables (`--color-accent`, `--color-accent-blue`, `--color-accent-dim`, `--color-border-focus`).
  - `compactMode` — toggles `.compact-mode` class on `html` and `body`.
  - `reduceMotion` — toggles `.reduce-motion` class on `html` and `body`.
- **Partially Wired**
  - `uiScale` — updates `--ui-scale` and `document.documentElement.style.fontSize`, but most components use hardcoded `px` font/padding sizes so scale changes have minimal visual effect.

### 4. Editor (`components/settings/categories/EditorSettings.tsx`)
- **Wired**
  - `restoreDefaultLayout` — now calls `usePanelStore.getState().resetLayout()` in `store/useSettingsStore.ts`.
  - `showMinimap` — unified single source of truth read by `FlowCanvas.tsx` and toggled by `TopBar.tsx`.
  - `Dockable Floating Panels` — updated from stale `"Coming Soon"` badge to `"Active"` (reflecting Dockview float/dock/popout support).
- **Not Wired**
  - `explorerWidth`, `propertiesWidth`, `bottomPanelHeight` — ignored by Dockview (`store/usePanelStore.ts` uses its own `DEFAULT_PANEL_WIDTHS` and `panelWidths`).
  - `autoExpandPanels` — not read anywhere.
  - `rememberPanelSizes` — not read anywhere (Dockview always persists layout via `STORAGE_KEY`).

### 5. Canvas (`components/settings/categories/CanvasSettings.tsx`)
- **Wired**
  - `showGrid` — unified single source of truth read by `FlowCanvas.tsx` / `SchemaCanvas.tsx` and toggled by `TopBar.tsx`.
  - `snapToGrid` — wired to React Flow `snapToGrid` in `FlowCanvas.tsx` and `SchemaCanvas.tsx`.
  - `gridDensity` — wired to `Background` `gap` and `snapGrid` in `FlowCanvas.tsx` and `SchemaCanvas.tsx`.
  - `edgeStyle` — wired to edge `type` and `connectionLineType` in `FlowCanvas.tsx` and `SchemaCanvas.tsx`.
  - `smoothNodeAnimation` — wired via `.no-node-animation` in `settingsApplier.ts` and `app/globals.css`.
- **Not Wired**
  - `zoomSensitivity`, `panSpeed`, `smoothZoom`, `connectionPreview` — not yet read by `FlowCanvas.tsx` or `SchemaCanvas.tsx`.

### 6. Compiler (`components/settings/categories/CompilerSettings.tsx`)
- **Wired**
  - `defaultBoard` — dropdown is now populated dynamically from `getAllBoards()` in `lib/registry/boards/`, and `DefaultBoardOption` is widened to `string`.
- **Not Wired**
  - `optimizationLevel` — not passed to compiler or `/api/verify`.
  - `generateComments` — not read by compiler backend code generators.
  - `codeFormatting` — not read by compiler backend code generators.
  - `verboseOutput` — not read by compiler or diagnostics UI.
  - `outputFolder` — display-only `./build`, never used.

### 7. Simulation (`components/settings/categories/SimulationSettings.tsx`)
- **Wired**
  - `simulationSpeed` — used as initial speed default in `store/useSimulationStore.ts` and updates live running speed via `useSimulationStore.getState().setSpeed(val)`.
  - `simulationTimeout` — enforced in `store/useSimulationStore.ts` to auto-pause continuous simulation runs.
  - `serialMonitorAutoOpen` — wired in `store/useSimulationStore.ts` to call `usePanelStore.getState().openSimulationPanel()` on `[Serial Monitor]` output.
  - `liveGpioPreview` — wired in `BoardNode.tsx`, `ComponentNode.tsx`, and `SchemaCanvas.tsx` for live pin badges, wire animation, actuator glow, and inline sensor controls.
- **Not Wired**
  - `autoResetMCU` — not yet wired to auto-reset hook on every restart.

### 8. Keybindings (`components/settings/categories/KeybindingsSettings.tsx`)
- **Read-Only Reference List**
  - Local search filtering works inside the tab, but shortcuts are hardcoded in `components/editor/TopBar.tsx` and not driven by `settings.keybindings`.
  - Several listed shortcuts (`Ctrl + D`, `Ctrl + 0`, `Ctrl + Shift + C`) should be verified against actual handlers.

### 9. Extensions (`components/settings/categories/ExtensionsSettings.tsx`) & About (`components/settings/categories/AboutSettings.tsx`)
- **Placeholders**
  - `Install` button triggers `alert(...)`.
  - `Check for Updates` triggers `alert(...)`.
  - `Open Documentation` triggers `alert(...)`.

---

## Suggested Fix Order (When Ready)
1. **Quick wins**: Wire `recentLimit` in `SplashScreen.tsx`, `searchQuery` filtering in `PreferencesModal.tsx`, `restoreDefaultLayout` -> `usePanelStore.getState().resetLayout()`, and subscribe `theme: 'system'` to `matchMedia` change events.
2. **Single source of truth for Canvas/Editor**: Unify `showGrid` and `showMinimap` between `useSettingsStore` and `useFlowStore`; wire `snapToGrid`, `gridDensity`, `edgeStyle`, `zoomSensitivity`, and `panSpeed` into `FlowCanvas.tsx` & `SchemaCanvas.tsx`.
3. **Canonical board IDs in CompilerSettings**: Populate `defaultBoard` dropdown directly from `getAllBoards()` in `lib/registry/boards/`.
4. **Simulation & Compiler flags**: Wire `autoResetMCU`, `serialMonitorAutoOpen`, `liveGpioPreview`, and pass `generateComments` / `optimizationLevel` / `verboseOutput` into `CompileRequest` and `/api/verify`.
