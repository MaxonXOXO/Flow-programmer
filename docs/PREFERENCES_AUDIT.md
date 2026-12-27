# Flow-IDE Preferences Audit

Audit of `components/settings/`, `store/useSettingsStore.ts`, and `lib/settings/settingsApplier.ts` against actual consumers across `app/`, `components/`, `lib/`, and `store/`.

## Summary

| Category | Total | Wired | Partially Wired | Not Wired / Broken | Placeholder |
| --- | :---: | :---: | :---: | :---: | :---: |
| Preferences Modal | 1 | 0 | 0 | 1 | 0 |
| General | 5 | 2 | 0 | 3 | 0 |
| Appearance | 5 | 3 | 2 | 0 | 0 |
| Editor | 7 | 0 | 0 | 7 | 0 (+2 Coming Soon) |
| Canvas | 9 | 0 | 0 | 9 | 0 |
| Compiler | 6 | 0 | 1 | 5 | 0 (+1 Coming Soon) |
| Simulation | 5 | 0 | 0 | 5 | 0 (+2 Coming Soon) |
| Keybindings | 1 | 0 | 0 | 1 (read-only list) | 0 (+1 Coming Soon) |
| Extensions | 3 | 0 | 0 | 0 | 3 (+1 Coming Soon) |
| About | 2 | 0 | 0 | 0 | 2 |

---

## Detailed Findings

### 1. Preferences Modal (`components/settings/PreferencesModal.tsx`)
- **Global Search Bar (`searchQuery`)** — **Broken**
  - When a query is entered, `PreferencesModal` renders all 9 category components unfiltered under the `"Search Results for ..."` heading instead of filtering matching settings.
  - `searchQuery` is only read inside `PreferencesModal.tsx` and `store/useSettingsStore.ts`.

### 2. General (`components/settings/categories/GeneralSettings.tsx`)
- **Wired**
  - `startupWorkspace` — read in `app/page.tsx` (lines 21, 45, 48).
  - `confirmUnsaved` — read in `app/editor/page.tsx` (line 64) and `components/editor/WorkspaceTabBar.tsx` (line 171).
  - YAML Import / Export (`exportYamlSettings`, `importYamlSettings`) and `resetCategory('general')` work inside `store/useSettingsStore.ts`.
- **Not Wired**
  - `autoSave` (and `autoSaveIntervalMs` in `lib/settings/defaultSettings.ts`) — not read anywhere outside settings.
  - `checkForUpdates` — not read anywhere outside settings.
  - `recentLimit` — `components/editor/SplashScreen.tsx` (lines 41–44) loads all entries from `localStorage.getItem('fp_project_history')` without slicing to `recentLimit`.

### 3. Appearance (`components/settings/categories/AppearanceSettings.tsx`)
- **Wired** (via `lib/settings/settingsApplier.ts`)
  - `accentColor` — updates CSS variables (`--color-accent`, `--color-accent-blue`, `--color-accent-dim`, `--color-border-focus`).
  - `compactMode` — toggles `.compact-mode` class on `html` and `body`.
  - `reduceMotion` — toggles `.reduce-motion` class on `html` and `body`.
- **Partially Wired**
  - `theme` — `dark`/`light` work via `data-theme`, but `system` only checks `window.matchMedia('(prefers-color-scheme: dark)').matches` once on apply without subscribing to OS theme changes.
  - `uiScale` — updates `--ui-scale` and `document.documentElement.style.fontSize`, but most components use hardcoded `px` font/padding sizes so scale changes have minimal visual effect.

### 4. Editor (`components/settings/categories/EditorSettings.tsx`)
- **Not Wired (all active controls)**
  - `explorerWidth`, `propertiesWidth`, `bottomPanelHeight` — ignored by Dockview (`store/usePanelStore.ts` uses its own `DEFAULT_PANEL_WIDTHS` and `panelWidths`).
  - `restoreDefaultLayout` — in `store/useSettingsStore.ts` (lines 141–145), only resets the three unused numbers instead of calling `usePanelStore.getState().resetLayout()`.
  - `showMinimap` — disconnected duplicate; `components/editor/FlowCanvas.tsx` and `components/editor/TopBar.tsx` read `useFlowStore().showMinimap` instead.
  - `autoExpandPanels` — not read anywhere.
  - `rememberPanelSizes` — not read anywhere (Dockview always persists layout via `STORAGE_KEY`).
- **Stale Placeholder**
  - `Dockable Floating Panels` is marked `"Coming Soon"` even though Dockview already supports floating and popout panels (`store/usePanelStore.ts`, `components/editor/DockviewWorkspace.tsx`).

### 5. Canvas (`components/settings/categories/CanvasSettings.tsx`)
- **Not Wired (all 9 controls)**
  - `showGrid` — disconnected duplicate; `components/editor/FlowCanvas.tsx`, `components/schema/SchemaCanvas.tsx`, and `components/editor/TopBar.tsx` read `useFlowStore().showGrid` instead.
  - `snapToGrid` — not wired to React Flow (`snapToGrid` prop). Only exists as an optional field in `lib/project/types.ts`.
  - `gridDensity` — `Background` `gap={20}` is hardcoded in both `FlowCanvas.tsx` (line 1022) and `SchemaCanvas.tsx` (line 329).
  - `zoomSensitivity`, `panSpeed`, `smoothZoom`, `smoothNodeAnimation`, `edgeStyle`, `connectionPreview` — none are read by `FlowCanvas.tsx` or `SchemaCanvas.tsx`.

### 6. Compiler (`components/settings/categories/CompilerSettings.tsx`)
- **Partially Wired**
  - `defaultBoard` — read in `app/page.tsx` (line 24) and `components/editor/SplashScreen.tsx` (line 32). However, dropdown values (`arduino_uno`, `esp32`, `esp8266`) should be validated/aligned against canonical board IDs in `lib/registry/boards/` (e.g. `nodemcu_v2`), and newer registered boards (`arduino_mega`, `stm32_bluepill`, `rpi_pico`) are missing.
- **Not Wired**
  - `optimizationLevel` — not passed to compiler or `/api/verify`.
  - `generateComments` — not read by compiler backend code generators.
  - `codeFormatting` — not read by compiler backend code generators.
  - `verboseOutput` — not read by compiler or diagnostics UI.
  - `outputFolder` — display-only `./build`, never used.

### 7. Simulation (`components/settings/categories/SimulationSettings.tsx`)
- **Previously Not Wired (all 5 controls)**
  - `simulationSpeed` — now used as initial speed default in `store/useSimulationStore.ts` (if present).
  - `simulationTimeout` — now enforced in `store/useSimulationStore.ts` to auto-pause continuous simulation runs.
  - `autoResetMCU` — not yet wired to auto-reset hook on every restart.
  - `liveGpioPreview` — not yet wired to toggle board-level pin highlighting in `SchemaCanvas` / `BoardNode`.
  - `serialMonitorAutoOpen` — not yet wired to auto-open `SimulationPanel` when `Serial.print` runs.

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
