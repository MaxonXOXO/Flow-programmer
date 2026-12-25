# Flow-IDE — Architecture Audit: Source Extraction & Verification

> **Audit Mode:** Investigation & source extraction only. No source files, tests, configs, or dependencies were modified during this audit.
>
> **Legend for classifications:**
> - **Confirmed** — Directly observed in source code at the cited lines.
> - **Potential Risk** — Code permits a failure mode or architectural drift under specific inputs/sequences not prevented locally.
> - **Requires Further Validation** — Cannot be definitively verified without runtime execution or external toolchain compilation.

---

## 1. Repository Snapshot

- **Branch:** `master`
- **HEAD Commit:** `1622d95029eb288df15bdbcb4095cb3cc3fcbfda` (12 commits ahead of `origin/master` @ `0939038`)
- **Working Tree Status (`git status -s`):**
  - **Modified (24):**
    - `app/editor/page.tsx`, `app/globals.css`
    - `components/editor/FlowCanvas.tsx`, `components/editor/Sidebar.tsx`
    - `components/nodes/BaseNode.tsx`, `components/schema/SchemaCanvas.tsx`
    - `lib/compiler/backend/baseCppGenerator.ts`, `lib/compiler/ir/irBuilder.ts`, `lib/compiler/packages/componentExpander.ts`, `lib/compiler/packages/packageValidator.ts`, `lib/compiler/parser/graphParser.ts`
    - `lib/registry/components/actuators/{hc05_bluetooth,lcd_16x2,nrf24l01,oled_display,servo_motor}.ts`, `lib/registry/components/sensors/dht11.ts`, `lib/registry/components/componentIcon.tsx`
    - `package.json`, `package-lock.json`
    - `scratch/test-adr001-core-stack.ts`, `scratch/test-canonical-component-icon.ts`
    - `store/usePanelStore.ts`, `store/userFlowStore.ts`
  - **Deleted (5):**
    - `components/windowManager/{DockZonePreview,DockablePanel,FloatLayer,ResizeHandle}.tsx`
    - `lib/windowManager/types.ts`
  - **Untracked (3):**
    - `ADR/` (`ADR/ADR 001.md`)
    - `components/Customkit/ModuleIcons.tsx`
    - `components/editor/DockviewWorkspace.tsx`

### Relevant Directory Structure

```text
app/
  editor/page.tsx              # Editor shell hosting ActivityBar + DockviewWorkspace
  globals.css                  # CSS variables + .dockview-theme-flow
components/
  Customkit/ModuleIcons.tsx    # Custom 24x24 line-art hardware SVGs
  editor/
    ActivityBar.tsx
    CodePanel.tsx              # Invokes compile() + hosts legacy C++ reverse parser
    DockviewWorkspace.tsx      # dockview-react workspace shell
    FlowCanvas.tsx
    ProjectExplorer.tsx
    PropertiesPanel.tsx
    Sidebar.tsx
    WorkspaceTabBar.tsx
  nodes/BaseNode.tsx
  schema/{BoardNode,ComponentNode,SchemaCanvas,UnoNode}.tsx
flow-packages/*.flow.json      # 22 component subflow graphs
lib/
  compiler/
    analysis/                  # Program Relationship Model builder & diagnostics
    api/{compile,index,types}.ts
    ast/ast.ts
    backend/{additionalBackends,arduinoBackend,baseCppGenerator,esp32Backend,index,registry,types}.ts
    build/{index,manifest,types}.ts
    dependencies/{index,resolver,types}.ts
    diagnostics/{index,types}.ts
    flow/flowControl.ts
    generator/arduinoGenerator.ts  # Unused legacy file
    ir/{index,irBuilder,lowering,types}.ts
    packages/{componentExpander,index,packageContract,packageDispatcher,packageResolver,packageValidator}.ts
    parser/{expressionParser,graphParser,nodeNormalizer}.ts
    runtime/simulationEngine.ts
    semantic/semanticAnalyzer.ts
    symbols/symbolTable.ts
    validators/compilerValidator.ts
  ir/{cppParser,layout}.ts     # Legacy C++ -> Flow reverse parser (used by CodePanel)
  packages/{packageGraphInstantiator,packageLoader}.ts
  project/{hardwareValidator,projectManager,projectSchema,types}.ts
  registry/
    boards/{index,targets,mcus,types,arduino_uno,arduino_mega_2560,esp32,nodemcu_v2,stm32_bluepill,raspberry_pi_pico}.ts
    components/{index,types,componentIcon.tsx,sensors/*,actuators/*}
store/{compileRequest,nodeIdentity,usePanelStore,userFlowStore,useSettingsStore}.ts
scratch/test-*.ts              # 41 standalone TS test scripts
```

### Implemented vs. Planned (per `ADR/ADR 001.md`)

| Capability | Status | Evidence |
| --- | --- | --- |
| Stateless TS `compile()` API | Implemented | `lib/compiler/api/compile.ts:179-428` |
| Strict hardware/project validation (no silent Uno fallback in `compile()`) | Implemented | `lib/registry/boards/index.ts:81-206` |
| Normalization, component expansion, flow control, Universal AST | Implemented | `lib/compiler/parser/{nodeNormalizer,graphParser}.ts`, `lib/compiler/packages/componentExpander.ts` |
| Program Relationship Model analysis | Implemented | `lib/compiler/analysis/relationshipBuilder.ts` |
| Target-aware semantic + schematic validation | Implemented | `lib/compiler/validators/compilerValidator.ts`, `lib/compiler/semantic/semanticAnalyzer.ts` |
| Explicit IR + Target lowering (incl. ESP32 LEDC PWM) | Implemented | `lib/compiler/ir/{irBuilder,lowering}.ts` |
| Central dependency resolver & conflict diagnostics | Implemented | `lib/compiler/dependencies/resolver.ts` |
| Multi-target C++ emission & deterministic `ProjectBuildManifest` | Implemented | `lib/compiler/backend/*.ts`, `lib/compiler/build/manifest.ts` |
| 22 `flowpkg` subflow component packages | Implemented | `flow-packages/*.flow.json`, `lib/registry/components/{sensors,actuators}/*.ts` |
| Dockview workspace integration | Implemented | `components/editor/DockviewWorkspace.tsx`, `store/usePanelStore.ts` |
| Native toolchain invocation, flashing/upload, serial monitor, debugger | **Not implemented** (Planned) | No API routes in `app/`; manifest files are preview-only |
| `.flowpkg/` project archive bundle & multi-project workspace | **Not implemented** (Planned) | Project schema exists in `lib/project/`; no bundle export/import |
| Monorepo split (`apps/*`, `packages/flow-*`) | **Not implemented** (Planned) | All modules live under `lib/` |
| Rust compiler core (`compiler-core/`) | **Not implemented** (Planned) | Compiler is pure TypeScript |

---

## 2. Actual Architecture Diagram

```mermaid
flowchart TD
    UI["Editor UI (FlowCanvas / SchemaCanvas / PropertiesPanel / DockviewWorkspace)"]
    Store["Zustand: useFlowStore (store/userFlowStore.ts)"]
    Bridge["buildCompileRequestFromState (store/compileRequest.ts)"]
    CodePanel["CodePanel.tsx (line 92)"]

    UI <--> Store
    Store --> Bridge --> CodePanel
    CodePanel --> Compile["compile(request) (lib/compiler/api/compile.ts)"]

    subgraph Pipeline["Actual 9-Stage Compiler Pipeline"]
        S1["1. resolveHardwareContractDetailed\n(lib/registry/boards/index.ts)"]
        S2["2. GraphToASTCompiler.compile()\nnormalizer -> expandComponentGraphs -> flowControl -> AST\n(lib/compiler/parser/graphParser.ts)"]
        S3["3. expandForRelationshipAnalysis (2nd expansion)\n-> buildProgramRelationshipModel\n(lib/compiler/api/compile.ts, analysis/)"]
        S4["4. CompilerValidator.validateDiagnostics()\nschema validation + SemanticAnalyzer\n(lib/compiler/validators/compilerValidator.ts)"]
        S5["5. buildIR(ast, hardware, schemaNodes, schemaEdges)\n(lib/compiler/ir/irBuilder.ts)"]
        S6["6. lowerIRForTarget(ir, targetDef)\n(lib/compiler/ir/lowering.ts)"]
        S7["7. resolveDependencies(loweredIr, targetDef)\n(lib/compiler/dependencies/resolver.ts)"]
        S8["8. getBackend(targetId) -> backend.validate() [no-op]\n-> backend.generateFromIR()\n(lib/compiler/backend/baseCppGenerator.ts)"]
        S9["9. generateBuildManifest()\n(lib/compiler/build/manifest.ts)"]

        S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7 --> S8 --> S9
    end

    Compile --> S1
    S9 --> Result["CompileResult (diagnostics, ast, ir, loweredIr, dependencies, generatedCode, buildManifest)"]
    Result --> CodePanel

    %% Legacy reverse path
    CodePanel -. "Legacy C++ -> Flow sync" .-> LegacyIR["lib/ir/cppParser.ts + lib/ir/layout.ts"]

    %% Registries
    Boards["Board / MCU / Target Registries\n(lib/registry/boards/*.ts)"] -.-> S1
    Boards -.-> S4
    Boards -.-> S6
    Boards -.-> S7
    Pkgs["Component Package Registry\n(lib/registry/components/index.ts + flow-packages/*.flow.json)"] -.-> S2
    Pkgs -.-> S3
    Pkgs -.-> S5
    Pkgs -.-> S7
    Pkgs -.-> S8
```

---

## 3. Compiler Pipeline

### Entry Point & Frontend Bridge
- **Frontend → Compiler:** `components/editor/CodePanel.tsx:92` calls `compile(request)` using the payload built by `buildCompileRequestFromState(state)` in `store/compileRequest.ts:18-52`.
  - No silent board/target fallback is injected in `store/compileRequest.ts:19-20` (`boardId` falls back from `hardware.boardId` to legacy `project.platform` to `''`; `targetId` defaults to `''`).
- **Compiler Entry Point:** `compile(request: CompileRequest): CompileResult` in `lib/compiler/api/compile.ts:179-428`.
  - Clones input nodes/edges/subFlows (`cloneGraphNode`, `cloneGraphEdge`, `cloneSubFlows`, `compile.ts:34-98, 226-231`) so callers' objects are not mutated.
  - Note: `subflowOverrides` is shallowly type-cast via `adaptSubflowOverrides` (`compile.ts:100-105`), not deep-cloned.

### Stage-by-Stage Map

| Stage | File & Function | Lines | Input → Output | Error Handling |
| --- | --- | --- | --- | --- |
| 1. Hardware contract | `lib/registry/boards/index.ts` → `resolveHardwareContractDetailed` | `81-206` | `(boardId, targetId)` → `HardwareContractResolution` | Returns `{ success: false, diagnostics }` on missing/unknown/incompatible board/target |
| 2. Normalize, expand, AST | `lib/compiler/parser/graphParser.ts` → `GraphToASTCompiler.compile` | `compile.ts:236-248` | Cloned flow/schema graphs + `subFlows` + `subflowOverrides` → `ProgramNode` | Catches `FlowControlError`, `ComponentExpanderError`, `PackageResolverError`, unknown errors; aborts early (`compile.ts:249-288`) |
| 3. Relationship model | `lib/compiler/api/compile.ts` → `expandForRelationshipAnalysis` + `buildProgramRelationshipModel` | `107-164`, `291-320` | Cloned flow/schema graphs (**expanded a second time**) + `ast` → diagnostics | Catches any error and pushes `RELATIONSHIP_ANALYSIS_FAILED`, **continues** pipeline |
| 4. Semantic & schematic validation | `lib/compiler/validators/compilerValidator.ts` → `CompilerValidator.validateDiagnostics` | `75-156`, `compile.ts:323-330` | `ast`, `schemaNodes`, `schemaEdges`, `hardware` → `CompilerDiagnostic[]` | Appends diagnostics, **continues** to IR/lowering/deps |
| 5. IR construction | `lib/compiler/ir/irBuilder.ts` → `buildIR` | `373-615`, `compile.ts:333` | `ast`, `hardware`, `schemaNodes`, `schemaEdges` → `IRProgram` | Swallows `resolvePackageImplementation` errors (`irBuilder.ts:482-484`) |
| 6. Target lowering | `lib/compiler/ir/lowering.ts` → `lowerIRForTarget` | `51-466`, `compile.ts:336-337` | `IRProgram`, `targetDef` → `LoweredIRProgram` | Emits structured diagnostics (e.g. `LOWERING_ADC_UNSUPPORTED`, `LOWERING_PIN_NO_PWM`) |
| 7. Dependency resolution | `lib/compiler/dependencies/resolver.ts` → `resolveDependencies` | `277-577`, `compile.ts:340-341` | `LoweredIRProgram`, `targetDef` → `ResolvedDependencies` | Emits structured diagnostics; swallows `resolvePackageImplementation` errors (`resolver.ts:320-322`) |
| 8. Backend validation & abort gate | `lib/compiler/backend/registry.ts` → `getBackend`, `compile.ts:344-384` | `344-384` | `hardware.targetId`, `ast` | Aborts if `!backend` or `hasErrors(diagnostics)`; note all backends' `validate()` return `[]` |
| 9. Codegen & build manifest | `backend.generateFromIR` + `generateBuildManifest` | `compile.ts:387-427`, `manifest.ts:301-393` | `loweredIr`, `dependencies`, `hardware`, `project.name` → `GeneratedCode` + `ProjectBuildManifest` | Caught as `BACKEND_GENERATION_FAILED` |

### Registries
- **Hardware targets/boards/MCUs:** `lib/registry/boards/index.ts:23-39` (`BOARD_REGISTRY`, `MCU_REGISTRY`, `TARGET_REGISTRY`), populated from `arduino_uno.ts`, `arduino_mega_2560.ts`, `esp32.ts`, `nodemcu_v2.ts`, `stm32_bluepill.ts`, `raspberry_pi_pico.ts`, `mcus.ts`, and `targets.ts`.
- **Flow Packages:**
  - Authoritative runtime registry: `lib/registry/components/index.ts` (imports 22 `.ts` package definitions that each import their corresponding `flow-packages/*.flow.json` subflow graph).
  - Legacy parallel loader: `lib/packages/packageLoader.ts:29-31` registers **only** `ultrasonic_hcsr04`.

---

## 4. IR Construction Analysis (`lib/compiler/ir/irBuilder.ts`)

### Types Consumed & Produced (`lib/compiler/ir/types.ts`)
- `IRPinBinding` (`types.ts:4-11`): `{ componentInstanceId, packageId, instanceName, componentPin, boardPin, signal }`
- `IRComponentInstance` (`types.ts:13-23`): `{ instanceId, packageId, instanceName, pins, params, requiredHeaders, requiredLibraries, globals, setupStatements }`
- `IRStatement` (`types.ts:25-52`): union of `VarDecl`, `Assign`, `PinMode`, `DigitalWrite`, `AnalogWrite`, `Delay`, `SerialPrint`, `PeripheralOp`, `If`, `For`, `Return`, `Expr`
- `IRExpression` (`types.ts:54-63`): union of `Literal`, `Var`, `DigitalRead`, `AnalogRead`, `PulseIn`, `SerialReadInt`, `Binary`, `Unary`, `Call`
- `IRFunction` (`types.ts:65-71`)
- `IRProgram` (`types.ts:73-80`): `{ hardware, components, pinBindings, functions, setup, loop }`
- `LoweredIRProgram` (`types.ts:82-90`): wraps `ir` plus `targetId`, `targetCapabilities`, `loweredSetup`, `loweredLoop`, `loweredFunctions`, `diagnostics`

### Responsibility Matrix

| Responsibility | Exact Location | Input → Output | Key Transformations | Dependencies | Error Handling / Implicit Fallbacks |
| --- | --- | --- | --- | --- | --- |
| AST expr → IR expr | `irBuilder.ts:124-180` (`astExprToIR`) | `ExpressionNode` → `IRExpression` | Special-cases `digitalRead`, `analogRead`, `pulseIn`, `Serial.parseInt`; others become generic `Call` | `ast/ast.ts` | Missing `pulseIn` arg[1] defaults to `{ kind: 'Var', name: 'HIGH' }` (`line 167`) |
| AST stmt → IR stmt[] | `irBuilder.ts:182-341` (`astStmtToIR`) | `StatementNode` → `IRStatement[]` | Flattens `BlockStatement`; lifts `pinMode`, `digitalWrite`, `analogWrite`, `delay`, `delayMicroseconds`, `Serial.print(ln)` | `ast/ast.ts` | Missing `init` defaults to `int i = 0` (`235-240`); missing `digitalWrite` val defaults to `HIGH` (`285`); missing `analogWrite` defaults to `255` (`295`); missing `delay` defaults to `1000ms`/`10us` (`304, 314`) |
| Pin binding construction | `irBuilder.ts:382-443` (`buildIR`) | `schemaNodes`, `schemaEdges`, `hardware` → `pinBindings` + `pins` | Pairs board↔component edges, skips power/ground, formats `cppPin = formatPinForCpp(w.boardPin, hardware)`, stores both original and lowercase pin keys | `isBoardNode`, `isPowerOrGroundPin`, `formatPinForCpp`, `getComponentPackage` | Unknown pin signal falls back to `'power'` (if name matches power list) else `'digital'` (`426`); board↔board and component↔component edges skipped silently (`392`) |
| Component instance naming | `irBuilder.ts:80-91` (`resolveDeterministicInstanceName`) | `(node, packageId)` → `string` | Explicit `instanceName` (sanitized) or `sanitizeIdentifier(`${packageId}_${componentInstanceId || node.id}`)` | `sanitizeIdentifier` (`packages/componentExpander.ts`) | **No uniqueness check** in `buildIR` |
| Package impl resolution | `irBuilder.ts:478-485` | `(pkg \|\| packageId, hardware.targetId)` → `resolvedImpl` | Calls `resolvePackageImplementation` | `packages/packageResolver.ts` | `catch { resolvedImpl = undefined }` — silently swallows errors |
| Dependency & setup/global extraction | `irBuilder.ts:487-555` | `depSources`, `pins`, `sanitizedParams`, `instanceName` → `requiredHeaders`, `requiredLibraries`, `globals`, `compSetup` | Picks `resolvedImpl.dependencies` if present, else `pkg.dependencies`; deduplicates each list via `Set`; marks `libraryManagedComponentIds` if `requiredHeaders.length > 0 \|\| globals.length > 0` | `interpolatePlaceholders` | Drops `dep.setup` lines with unresolved `$tokens` (`525-527`); **no** unresolved check on `dep.globals` (`513-520`) |
| Placeholder interpolation | `irBuilder.ts:93-108` (`interpolatePlaceholders`) | `(template, pins, params, instanceName)` → `string` | Replaces `/\$([a-zA-Z0-9_]+)/g` against `$instanceName`, `$instance`, `pins`, `params` (exact & lowercase) | None | Leaves unmatched tokens verbatim (`return '$' + key`, line `106`) |

### Deep-Dive Investigations

#### A. Target Independence — **Confirmed Violation**
Target-specific formatting and target-specific dependency baking happen **inside** `buildIR()` rather than being deferred solely to lowering/backend:
- `formatPinForCpp(boardPin, hardware)` (`lib/compiler/ir/irBuilder.ts:57-66`) strips AVR `D\d+` prefixes (`59-61`) and Xtensa `GPIO\d+` prefixes (`62-64`). It is invoked at lines `438` (populating `IRComponentInstance.pins`), `583` (synthesized `PinMode.pin`), and `600` (inferred `PinMode.pin`).
- Result: `IRProgram` mixes raw identifiers (`IRPinBinding.boardPin = "D2"` or `"GPIO19"`) with pre-formatted C++ strings (`IRComponentInstance.pins.data = "2"`, `PinMode.pin = "19"`).
- `irBuilder.ts:481` resolves the target-specific package implementation (`resolvePackageImplementation(pkg || packageId, hardware.targetId)`) and interpolates target-specific C++ `globals` (e.g., `HardwareSerial& ... = Serial2;`) and `setupStatements` straight into `IRComponentInstance`.
- Consequence: `IRProgram` is **not** truly target-independent; re-lowering a single `IRProgram` for another target would retain the first target's `globals`, `setupStatements`, and Xtensa/AVR pin formatting.

#### B. Instance Naming — **Confirmed Potential Risk**
- `resolveDeterministicInstanceName` (`lib/compiler/ir/irBuilder.ts:80-91`) uses explicit `data.instanceName || data.params?.instanceName` (sanitized) when present, otherwise `sanitizeIdentifier(`${packageId}_${componentInstanceId || node.id}`)`.
- **Sanitization occurs** via `sanitizeIdentifier` (`packages/componentExpander.ts`).
- **Uniqueness is NOT enforced** inside `irBuilder.ts` or `CompilerValidator.ts:115-125` (where `this.globalScope.define(...)` registers each hardware symbol).
- **What happens on collision:** If two schema components supply the same explicit `instanceName` (e.g., via headless `compile()` request or imported JSON), `baseCppGenerator.ts:602-607` deduplicates *identical* global strings via `globalSeen`, masking exact duplicates; if their pin args differ, **two conflicting C++ global declarations with the same identifier** are emitted (C++ compile error).
- **UI mitigation:** On interactive Schema paste/drop, `store/nodeIdentity.ts:62-77` (`generateDeterministicInstanceName`) appends `_2`, `_3`, … on collision. This does not protect headless/API callers or hand-edited files.

#### C. Setup Pin Configuration — **Confirmed Risk + Signal-Direction Inversion**
- `configuredSetupPins` (`lib/compiler/ir/irBuilder.ts:406, 532-535, 584, 601`) is a `Set<string>` keyed **only by `cppPin`** (not `(pin, mode)`).
  - First-writer-wins: if a component sets `pinMode(2, INPUT)` and another statement wants `OUTPUT` on pin `2`, the second mode is silently skipped.
  - Component-provided `dep.setup` `pinMode(...)` lines are parsed via regex (`/pinMode\s*\(\s*([^,\s]+)\s*,/`, line `532`) and populate `configuredSetupPins`, so explicit `dep.setup` overrides both synthesized component pin modes (`576-593`) and inferred loop/function pin modes (`595-605`).
  - `libraryManagedComponentIds` (`540-542, 577-579`) skips `pinMode` synthesis for any component declaring `requiredHeaders.length > 0 || globals.length > 0`.
- **Confirmed Signal-Direction Inversion (`irBuilder.ts:586-592`):**
  ```ts
  if (binding.signal === 'digital_output' || binding.signal === 'pwm_output') {
    setupStatements.push({ kind: 'PinMode', pin: cppPin, mode: 'OUTPUT' });
  } else if (binding.signal === 'digital_input') {
    setupStatements.push({ kind: 'PinMode', pin: cppPin, mode: 'INPUT' });
  }
  ```
  In the component registry, `signal` describes **the component's pin direction**, not the MCU's:
  - `lib/registry/components/sensors/pir_motion.ts:26` declares `out` as `signal: 'digital_output'` with `setup: ['pinMode($out, INPUT);']`.
  - `lib/registry/components/sensors/flame_sensor.ts:26` declares `do` as `signal: 'digital_output'` with `setup: ['pinMode($do, INPUT);']`.
  - `lib/registry/components/actuators/relay.ts:26` declares `in` as `signal: 'digital_input'` with `setup: ['pinMode($in, OUTPUT);']`.
  This inversion is currently masked for built-in non-library components only because their explicit `dep.setup` `pinMode(...)` populates `configuredSetupPins` first. Any new custom component omitting explicit `dep.setup` `pinMode(...)` will receive an **inverted** MCU pin direction.
- Conflict validation upstream: `CompilerValidator.validateHardwareSchema` (`compilerValidator.ts:308-333`) catches `HARDWARE_PIN_COLLISION` for two distinct components on non-shareable pins, and `resolveDependencies` (`resolver.ts:426-474`) catches `DEPENDENCY_PIN_CONFLICT`, `DEPENDENCY_BUS_PIN_CONFLICT`, and `DEPENDENCY_SPI_CS_CONFLICT` — neither checks conflicting `INPUT` vs `OUTPUT` modes from explicit flow `pinMode` nodes on the same pin.

#### D. Placeholder Resolution — **Confirmed Gap in `globals`**
- Supported tokens (`irBuilder.ts:93-108`): `$instanceName`, `$instance`, `$<pinKey>` (exact & lowercase), `$<paramKey>` (exact & lowercase).
- Param precedence (`irBuilder.ts:445-471`): `pkg.properties[*].defaultValue` → `data.config` → `data.params`.
- **Unresolved placeholder handling:**
  - In `dep.setup`: dropped at `irBuilder.ts:525-527` (`if (!line || /\$[a-zA-Z_][a-zA-Z0-9_]*/.test(line)) return;`) and defensively again at `baseCppGenerator.ts:612-615`. No diagnostic is emitted when a setup line is dropped.
  - In `dep.globals`: **NO guard exists** at `irBuilder.ts:513-520` or `baseCppGenerator.ts:602-607`. If a required pin (e.g., `data` on `dht11`) is unwired, `DHT dht11_inst($data, DHT11);` leaks verbatim into emitted C++.
  - Static validation exists at registration time in `lib/compiler/packages/packageValidator.ts:539-551` (`UNDECLARED_PLACEHOLDER`), allowing `$instanceName` and `$instance` (`line 541`) plus declared pin/property IDs.

---

## 5. Package Resolution Analysis

Implementation: `lib/compiler/packages/packageResolver.ts:126-271` (`resolvePackageImplementation`).

### Deterministic Selection Order (`packageResolver.ts:176-184`)
1. `pkg.implementations[targetId]`
2. `pkg.implementations['generic']`
3. `pkg.implementations['default']`
4. `pkg.implementation`

Additionally, if `pkgOrId` is a string in `CANONICAL_PRIMITIVES_SET` (`packageResolver.ts:144-151`), it returns `{ strategy: 'builtin', version: 1, packageId, targetId }` immediately.

### A. Target-Specific Implementation Resolution Scenarios

| Scenario | Observed Behavior | Classification |
| --- | --- | --- |
| Package has `implementations[targetId]` | Returns that target's implementation and `impl.dependencies \|\| pkg.dependencies` (`packageResolver.ts:177, 266`). | Confirmed |
| Package has no `implementations[targetId]`, has `generic` / `default` / `implementation` | **Silently falls back** to `generic` → `default` → `implementation` (`178-184`). Because all 22 built-in packages define both `implementations.generic` and `implementation`, `UNSUPPORTED_TARGET` is **never thrown** for built-in packages on `pico_sdk`, `esp32_idf`, or `stm32_hal`. | Confirmed (Potential Risk) |
| Package has only generic dependencies | `impl.dependencies \|\| (pkg as any)?.dependencies` (`266`) returns generic deps; downstream `resolveDependencies` (`resolver.ts:337-359`) catches Arduino-specific headers on non-Arduino targets. | Confirmed |
| Resolution throws `PackageResolverError` | During AST expansion (`componentExpander.ts`), aborts `compile()` cleanly (`compile.ts:273-278`). During `irBuilder.ts:480-484` and `resolver.ts:315-322`, the exception is **silently caught and swallowed**. | Confirmed (Potential Risk) |
| Unsupported hardware | Relies on downstream `lowerIRForTarget` (`LOWERING_CAPABILITY_UNSUPPORTED`, `LOWERING_PULSEIN_UNSUPPORTED`, `LOWERING_TONE_UNSUPPORTED`) and `resolveDependencies` (`DEPENDENCY_TARGET_INCOMPATIBLE`) instead of rejecting at package resolution time. | Confirmed |

### B. Dependency Fallback
- In `lib/compiler/ir/irBuilder.ts:487-489`:
  ```ts
  const depSources = resolvedImpl?.dependencies
    ? [resolvedImpl.dependencies]
    : [pkg?.dependencies].filter(Boolean);
  ```
- If `resolvePackageImplementation` threw or returned an implementation with no `dependencies`, `irBuilder.ts` falls back to top-level `pkg.dependencies`. For `hc05_bluetooth` on `esp32_arduino`, `impl.dependencies` IS defined (with `includes: []`, `HardwareSerial& ... = Serial2`), which correctly replaces `SoftwareSerial.h` because `[]` is truthy. If a future target implementation omits `dependencies` intending "no dependencies", it would silently inherit `pkg.dependencies` (e.g., AVR-only headers). **Classification:** Potential Risk (undocumented contract).

---

## 6. Dependency Resolution Analysis

Implementation: `lib/compiler/dependencies/resolver.ts:277-577` (`resolveDependencies`).

### What It Actually Does
- **Core target headers (`resolver.ts:291-303`):** Adds `Arduino.h` for `esp32_arduino`/`esp8266_arduino`/`stm32_arduino`, `pico/stdlib.h` for `pico_sdk`, and FreeRTOS headers for `esp32_idf`. (Note: `arduino_uno` and `arduino_mega` do not add `Arduino.h` here; `generateBuildManifest` prepends it to `src/main.cpp` at `manifest.ts:209-214, 322`.)
- **Header deduplication (`325-328, 556-561`):** Normalizes `#include` directives via `normalizeIncludeDirective` into `includeSet`, then sorts deterministically with core headers first.
- **Library parsing & version conflict detection (`91-114, 362-382`):** Parses `"LibName@version"` into `libraryMap` keyed by lowercased name; detects `DEPENDENCY_LIBRARY_VERSION_CONFLICT` on mismatched versions.
- **Target incompatibility checks (`337-359`):** Flags `ARDUINO_SPECIFIC_HEADERS` (`resolver.ts:36-48`) as `DEPENDENCY_TARGET_INCOMPATIBLE` (error) on `pico_sdk`/`esp32_idf`/`stm32_hal`, and warns (`DEPENDENCY_TARGET_HEADER_COMPATIBILITY`) for `Servo.h`/`SoftwareSerial.h` on `esp32_arduino`.
- **Pin, bus & address conflicts (`404-553`):**
  - Allows shared `i2c` and shared `spi_bus` (`mosi`/`miso`/`sck`) lines across distinct instances.
  - Emits `DEPENDENCY_SPI_CS_CONFLICT`, `DEPENDENCY_BUS_PIN_CONFLICT`, `DEPENDENCY_PIN_CONFLICT`, `DEPENDENCY_I2C_ADDRESS_CONFLICT`, and warning `DEPENDENCY_I2C_NONDEFAULT_PIN`.
  - Validates `i2c`/`spi`/`uart` runtime requirements against `TargetDefinition.capabilities` (skips strict check for `generic`, `line 508`).

### Critical Confirmed Gap: Empty `libraries` for All Built-In Packages
- `ComponentDependencies` in `lib/registry/components/types.ts:107-114` defines **only** `{ includes?, globals?, setup? }` — there is **no `libraries` field** in the contract.
- A repository-wide scan of `lib/registry/components/**/*.ts` found **zero** `libraries:` declarations across all 22 built-in components.
- Even though `irBuilder.ts:504-512` and `resolver.ts:362-382` handle `requiredLibraries` via `as Record<string, any>`, `deps.libraries` is always `[]` for built-in components.
- Consequence: `platformio.ini` `lib_deps` (`manifest.ts:228-234`) and `sketch.yaml` `libraries` (`manifest.ts:253-259`) are never populated for third-party libraries (`DHT.h`, `LiquidCrystal_I2C.h`, `Adafruit_GFX.h`, `Adafruit_SSD1306.h`, `RF24.h`, `ESP32Servo.h`).
- **Transitive dependencies:** Not implemented anywhere.
- **Missing dependency detection:** No check verifies that every `#include` maps to an installed or declared library.

### Build Manifest (`lib/compiler/build/manifest.ts:301-393`)
- Emits deterministic sorted `files`: `<slug>.ino` + `src/main.cpp` (or `src/main.cpp` + `CMakeLists.txt` for `pico_sdk`), secondary function files, `platformio.ini`, `sketch.yaml`, and `flow-build.json`.
- `resolveBuildProfile` (`manifest.ts:187-207`) falls back through `BOARD_ALIAS_PROFILES` when `targetId === 'generic'` before falling back to `BOARD_AND_TARGET_PROFILES.generic`.

---

## 7. Backend & Target Lowering Analysis

### Actual 4-Layer Boundary
1. **Canonical IR (`lib/compiler/ir/irBuilder.ts`):** Already partially target-coupled (pin formatting + target `globals`/`setup`).
2. **Lowered IR (`lib/compiler/ir/lowering.ts`):**
   - Validates component header requirements against `targetCapabilities` (`lowering.ts:91-141`).
   - Validates `AnalogRead`, `DigitalRead`, `PinMode`, `DigitalWrite`, `AnalogWrite` pin capabilities against `board.pins` (`149-304`).
   - Rejects Arduino `pulseIn`/`tone`/`noTone` on native non-Arduino targets (`201-232`).
   - Lowers `AnalogWrite` to deterministic ESP32 LEDC calls (`ledcSetup(ch, 5000, 8)`, `ledcAttachPin(pin, ch)`, `ledcWrite(ch, val)`, max 16 channels) and removes redundant `PinMode(pin, 'OUTPUT')` (`306-373, 445-453`).
3. **Backend (`lib/compiler/backend/`):**
   - `registry.ts` registers 7 backends mapped from target IDs and aliases (`arduino_uno`, `arduino_mega`, `esp32_arduino`, `esp8266_arduino`, `stm32_arduino`, `pico_sdk`, `generic`).
   - All 6 subclasses (`arduinoBackend.ts`, `esp32Backend.ts`, `additionalBackends.ts`) are thin profile wrappers over `BaseCppGenerator` (`baseCppGenerator.ts`).
   - **All 6 backends implement `validate()` as `return [];`** (`arduinoBackend.ts:54-56`, `esp32Backend.ts:44-46`, `additionalBackends.ts:21-23`). The helper `validateBackendCapabilities()` (`registry.ts:114-194`) is never invoked in `compile()`.
4. **Final source & manifest (`baseCppGenerator.ts`, `manifest.ts`).**

### Specific Findings
- **Redundant pin conversion across 3 layers:** `D\d+` / `GPIO\d+` stripping exists independently in `irBuilder.ts:57-66`, `lowering.ts:32-37`, and `baseCppGenerator.ts:210-225` (`formatPin` only strips `D\d+`, not `GPIO\d+`).
- **Target- and component-specific logic leaking into `BaseCppGenerator`:**
  - `baseCppGenerator.ts:915-995` (`case 'PeripheralOp'`) hardcodes Arduino C++ emission for specific packages/ops: `oled_display` 3-arg `setCursor` → `setTextSize` + 2-arg `setCursor`, `uartWrite` → `.println()`, `uartRead` → `.readString()`, `rfWrite`/`rfRead` → `RF24` + Arduino `String` blocks, `dc_motor` `drive` → comment, `ledc_setup`/`ledc_attach`/`ledc_write`.
  - `isPicoSdk` branching sits directly inside `BaseCppGenerator` (`generateCppFromIR` / `generateIRStatement`).
- **Hidden defaults:**
  - `TARGET_GENERIC` (`lib/registry/boards/targets.ts:75-82`) sets `mcuId: 'atmega328p'` and `defaultCompiler: 'arduino_cpp'`.
  - `GenericCppBackend` (`additionalBackends.ts:151-160`) emits `Serial.begin(9600);` and `.ino` extension.
  - `ArduinoCppBackend` constructor defaults `targetId = 'arduino_uno'` (`arduinoBackend.ts:32-36`).
- **Determinism:** Confirmed structurally — `BaseCppGenerator`, `resolveDependencies`, and `generateBuildManifest` sort components, pin bindings, includes, libraries, runtime requirements, and manifest file keys. (No runtime timestamps or random IDs appear in generated C++.)

### End-to-End Trace: `dht11` (`data` pin wired to `D2` on `arduino_uno`)
1. **Frontend (`store/compileRequest.ts:18-52`):** Packages `project: { hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' } }`, `schema` (`board` —[`D2`→`data`]→ `inst_dht11`), `flow` (`start_node` → `inst_dht11`).
2. **Hardware resolution (`lib/registry/boards/index.ts:81-206`):** Resolves `board: ArduinoUno`, `target: TARGET_ARDUINO_UNO`, `architecture: 'avr'`.
3. **Normalization & Expansion (`graphParser.ts` + `componentExpander.ts`):** Expands `inst_dht11` from `flow-packages/dht11.flow.json` into `read_temperature` (`peripheral_op`, `op: 'readTemperature'`, `peripheral: 'dht11'`, `instanceName: 'dht11_inst_dht11'`, `assignTo: 'out_dht11'`), `read_humidity` (`peripheral_op`, `op: 'readHumidity'`, `assignTo: 'humidity'`), and `return_dht`.
4. **AST (`graphParser.ts:549-584`):** Emits `PeripheralOp` nodes recovering `packageId` via `data?.params?.peripheral`.
5. **IR Construction (`irBuilder.ts:373-615`):**
   - `formatPinForCpp('D2', avr)` → `'2'`; stores `pins: { data: '2' }` and `pinBindings: [{ boardPin: 'D2', componentPin: 'data', signal: 'digital_output', instanceName: 'dht11_inst_dht11' }]`.
   - Merges default `sensorType: 'DHT11'` from `dht11.ts:40`.
   - Resolves `dht11.implementations.arduino_uno.dependencies` and interpolates `globals: ['DHT dht11_inst_dht11(2, DHT11);']`, `setupStatements: ['dht11_inst_dht11.begin();']`.
   - Marks `inst_dht11` in `libraryManagedComponentIds` so no spurious `pinMode(2, OUTPUT)` is synthesized.
6. **Lowering (`lowering.ts:51-466`):** Checks `DHT.h` (no bus cap error), passes `PeripheralOp` statements through unchanged.
7. **Dependencies (`resolver.ts:277-577`):** Emits `includes: ['#include <DHT.h>']`, `libraries: []` (missing `libraries` declaration), `runtimeRequirements: []`.
8. **Codegen (`baseCppGenerator.ts:565-690, 915-995`):** Emits `#include <DHT.h>`, `#define DHT11_INST_DHT11_DATA 2`, `DHT dht11_inst_dht11(2, DHT11);`, `void setup() { Serial.begin(9600); dht11_inst_dht11.begin(); }`, and `void loop() { auto out_dht11 = dht11_inst_dht11.readTemperature(); auto humidity = dht11_inst_dht11.readHumidity(); }`.
9. **Manifest (`manifest.ts:301-393`):** Emits `<slug>.ino`, `src/main.cpp` (with `#include <Arduino.h>` prepended), `platformio.ini` (no `lib_deps`), `sketch.yaml` (no `libraries`), and `flow-build.json`.

---

## 8. Flow Package Contract Analysis

Schema: `lib/registry/components/types.ts` (344 lines). Validator: `lib/compiler/packages/packageValidator.ts`.

### Representative Packages Inspected

| Role | Package | Files | Key Characteristics |
| --- | --- | --- | --- |
| Basic GPIO | `led` | `lib/registry/components/actuators/led.ts` + `flow-packages/led.flow.json` | 2 pins (`anode` `digital_input`, `cathode` `ground`), 1 prop (`state: 'HIGH'`), `setup: ['pinMode($anode, OUTPUT);']`, no includes/globals |
| Sensor | `ldr_light` | `lib/registry/components/sensors/ldr_light.ts` + `flow-packages/ldr_light.flow.json` | 2 pins (`pin1` `analog_output`, `pin2` `ground`), 1 output (`lightLevel: int`), exports `BasicSensorsManifest` (`foton.sensors.basic`) |
| Library-managed peripheral | `oled_display` | `lib/registry/components/actuators/oled_display.ts` + `flow-packages/oled_display.flow.json` | I2C (`sda`/`scl`), 7 props w/ defaults (`address: '0x3C'`, `width: 128`, `height: 64`, `size: 1`), `Wire.h`/`Adafruit_GFX.h`/`Adafruit_SSD1306.h`, `$instanceName` global + 3 setup calls |
| Target-specific implementations | `hc05_bluetooth`, `servo_motor` | `lib/registry/components/actuators/{hc05_bluetooth,servo_motor}.ts` | `hc05_bluetooth` overrides `esp32_arduino` to `includes: []`, `HardwareSerial& $instanceName = Serial2;`, `Serial2`-style `.begin(baud, SERIAL_8N1, $rx, $tx)`. `servo_motor` overrides `esp32_arduino` to `ESP32Servo.h`. |
| Setup/global/dep heavy | `nrf24l01` | `lib/registry/components/actuators/nrf24l01.ts` + `flow-packages/nrf24l01.flow.json` | 7 pins (SPI + `ce`/`csn`), 3 props (`channel: 76`, `address: '00001'`, `payload: ''`), 3 headers (`SPI.h`, `nRF24L01.h`, `RF24.h`), `RF24 $instanceName($ce, $csn);`, 4 setup calls |

### Is the Schema Purely Canonical? — **No (Confirmed)**
Legacy compatibility layers remain:
1. `lib/registry/components/types.ts:6` imports `type { Node, Edge } from '@xyflow/react'`.
2. `ComponentPackage` (`types.ts:318-340`) stamps flat compatibility shims (`id`, `name`, `category`, `icon`, `editable`, `packageId`) alongside `metadata`.
3. `PackageImplementation` (`types.ts:219-222`) retains legacy `type?: ImplementationType` (including `'ast'`).
4. `lib/packages/packageLoader.ts` is a parallel legacy loader that only registers `ultrasonic_hcsr04`.
5. Pin/output metadata is duplicated between `lib/registry/components/**/*.ts` and `flow-packages/*.flow.json`.
6. `ComponentDependencies` (`types.ts:107-114`) lacks a `libraries` property (see §6).

---

## 9. Dockview Lifecycle & Persistence Analysis

Files inspected: `components/editor/DockviewWorkspace.tsx` (314 lines), `store/usePanelStore.ts` (261 lines), `app/editor/page.tsx` (269 lines), `store/userFlowStore.ts`.

### A. Layout Persistence
- **Mechanism:** `localStorage` under key `flow-ide-dockview-layout-v1` (`usePanelStore.ts:8`).
- **When saved:** Every `api.onDidLayoutChange` calls `localStorage.setItem(STORAGE_KEY, JSON.stringify(api.toJSON()))` (`DockviewWorkspace.tsx:273-277`).
- **Versioning:** **None** — raw `api.toJSON()` payload has no Flow-IDE wrapper schema version. Only the storage key name carries `-v1`. (**Potential Risk**)
- **Restoration & corruption:** `api.fromJSON(parsed)` inside `try/catch`; checks only `if (api.getPanel('workspace')) restored = true` (`DockviewWorkspace.tsx:157-171`).
  - **Confirmed Potential Risk:** Partial restoration is possible — if `parsed` contains `workspace` but has corrupted/missing `sidebar`/`properties` entries, `restored` stays `true` instead of resetting to defaults. Also `panelWidths` is not persisted independently; it is re-seeded from `panel.group.api.width` after restore (`174-187`).

### B. Panel Lifecycle
- `floatPanel(id)` (`usePanelStore.ts:198-218`): Calls `api.addFloatingGroup(panel, ...)` — **moves** the existing panel instance (preserves React component state).
- `dockPanel(id)` (`usePanelStore.ts:220-239`): Calls `panel.api.close()` then `api.addPanel(...)` — **Confirmed Defect/Risk:** destroys and remounts the React component, resetting local component state (e.g., Sidebar search query, expanded Explorer folders, Properties local tab state).
- `onDidRemovePanel` (`DockviewWorkspace.tsx:228-245`): Re-adds `workspace` if it is ever removed and hides its group header when sole panel (`updateWorkspaceHeaderVisibility`, `40-46`).
- Duplicate panel creation: `showPanel(id)` checks `if (existing)` before calling `api.addPanel` (`usePanelStore.ts:154-169`). `onDidAddPanel` only syncs visibility/title and does not create panels.

### C. Width Management
- `panelWidths` (`usePanelStore.ts:27-30, 36-38`) clamped to `[180, 500]`.
- `restoreSidePanelWidths` (`usePanelStore.ts:44-53`) properly skips floating groups (`location.type !== 'grid'`) and the workspace group (`panel.group.id === wsGroupId`).
- **Potential Risk:** `scheduleRestoreWidths` (`DockviewWorkspace.tsx:204-212`) uses nested `requestAnimationFrame` calls with `isStructurallyMutatingRef` to suppress `onDidLayoutChange` width writes. On rapid sequential drags/toggles or slow frames, this can produce a visible 1-frame width flicker or briefly mask a legitimate manual resize.

### D. State Ownership
- **Confirmed Duplication:** Panel visibility is triplicated across:
  1. Dockview's internal panel tree (authoritative runtime state).
  2. `usePanelStore.panels.{sidebar,properties}.isVisible` (`usePanelStore.ts`).
  3. `useFlowStore.{showSidebar, showProperties}` (`userFlowStore.ts:670-699`).
- Synchronized across three places: `DockviewWorkspace.tsx:192-233`, `app/editor/page.tsx:81-86`, and `userFlowStore.ts:677-699`. This creates **potential risk** of transient drift or redundant renders if any caller mutates `useFlowStore` directly without going through `usePanelStore`.

---

## 10. Test Coverage & Real-World Validation

- **Total test scripts:** **41** standalone TypeScript scripts under `scratch/test-*.ts` (no Jest/Vitest runner configured in `package.json`).
- **Categories observed:**
  - **Core ADR 001 acceptance (237 assertions):** `test-adr001-core-stack.ts` (label invariance, duplicate instances, all 22 components validation/expansion/compile/C++ quality, zero silent Uno fallback, multi-target lowering & manifest, dependency dedup/conflicts, relationship model, stateless isolation).
  - **Package contract/expansion/resolution:** `test-package-{contract-validator,execution,graph-instantiation,registry-hardening,resolver-hardening}.ts`, `test-component-{expander-hardening,library-audit,migration-ldr,subflow-viewer}.ts`, `test-canonical-{package-contract,package-identity,primitives-consolidation,component-instance-binding}.ts`.
  - **Subflow lifecycle:** `test-subflow-{document-model,expansion,instance-compilation,override-lifecycle,override-persistence,unlock}.ts`, `test-explicit-entry-exit.ts`, `test-instance-scoped-variables.ts`.
  - **Compiler / targets / hardware:** `test-compiler.ts`, `test-compiler-hardening.ts`, `test-target-aware-backends.ts`, `test-board-target-audit.ts`, `test-canonical-hardware-model.ts`, `test-project-hardware-contract.ts`, `test-relationship-model-contract.ts`, `test-flow-control-primitives.ts`, `test-typed-function-ports.ts`, `test-full-flow-audit.ts`, `test-user-flow-audit.ts`.
  - **UI / settings / icons:** `test-canonical-component-icon.ts`, `test-canvas-node-visuals-and-subflow-alignment.ts`, `test-explorer-tree-and-subflow-clean.ts`, `test-generic-board-renderer.ts`, `test-project-manager.ts`, `test-schema-handle-synchronization.ts`, `test-settings-store.ts`, `test-yaml-settings.ts`.

### Missing Test Coverage (Confirmed)
- **Zero real C++ toolchain compilation tests** (`arduino-cli`, `platformio`, `avr-g++`, `xtensa-esp32-elf-g++`, `arm-none-eabi-g++`) — all C++ checks are string/regex assertions in TypeScript.
- **Zero automated Dockview / `usePanelStore` tests** (persistence, corrupted JSON recovery, float/dock state preservation, sibling width stability, Inspect Pins/Properties opening the panel).
- **Zero tests** for `dep.globals` with unwired required pins (`$data` leakage).
- **Zero tests** for synthesized `PinMode` direction on custom components lacking explicit `dep.setup` `pinMode(...)` (would expose the `digital_output` → `OUTPUT` inversion).
- **Zero tests** for duplicate explicit `instanceName` values in headless `compile()` calls.

---

## 11. Potential Architectural Violations (Consolidated Register)

| ID | Severity | Classification | File & Lines | Description | ADR 001 Rule / Area |
| --- | --- | --- | --- | --- | --- |
| V-01 | High | Confirmed | `lib/compiler/ir/irBuilder.ts:586-592` | `PinMode` synthesis maps `digital_output` → `OUTPUT` and `digital_input` → `INPUT`, inverted relative to component pin semantics (`pir_motion`, `flame_sensor`, `relay`). | Semantic correctness |
| V-02 | High | Confirmed | `lib/registry/components/types.ts:107-114`, `lib/compiler/dependencies/resolver.ts:362-382` | `ComponentDependencies` lacks `libraries`, and 0/22 built-in packages declare library dependencies — `platformio.ini` `lib_deps` and `sketch.yaml` `libraries` are always empty. | Central dependency system |
| V-03 | High | Confirmed | `lib/compiler/ir/irBuilder.ts:57-66, 438, 481, 583, 600` | Target-specific AVR/Xtensa pin formatting and target-resolved C++ `globals`/`setupStatements` are baked into `IRProgram`. | AST/IR target independence |
| V-04 | Medium | Confirmed | `lib/compiler/ir/irBuilder.ts:513-520`, `baseCppGenerator.ts:602-607` | No unresolved `$placeholder` guard on `dep.globals` (unlike `dep.setup`), allowing unwired required pins to leak `$token` into C++. | Codegen correctness |
| V-05 | Medium | Confirmed | `lib/compiler/packages/packageResolver.ts:176-184` | Built-in packages always fall back to `generic`/`implementation`, so `UNSUPPORTED_TARGET` is never thrown on `pico_sdk`/`esp32_idf`/`stm32_hal`. | Explicit target resolution |
| V-06 | Medium | Confirmed | `lib/compiler/backend/baseCppGenerator.ts:915-995` | `BaseCppGenerator` hardcodes package/target-specific Arduino C++ (`oled_display`, `hc05_bluetooth`, `nrf24l01`, `dc_motor`, `ledc*`, `isPicoSdk`). | Modular backends |
| V-07 | Medium | Confirmed | `lib/compiler/analysis/relationshipTypes.ts:1`, `lib/compiler/flow/flowControl.ts:1`, `lib/compiler/generator/arduinoGenerator.ts:1`, `lib/registry/components/types.ts:6` | Residual `@xyflow/react` type/value imports inside compiler and component contract modules. | Compiler does not depend on React |
| V-08 | Medium | Confirmed | `lib/compiler/api/compile.ts:236-248, 292-299` | `expandComponentGraphs()` runs **twice** per `compile()` invocation (once in `GraphToASTCompiler`, once in `expandForRelationshipAnalysis`). | Pipeline cleanliness / perf |
| V-09 | Medium | Confirmed | `lib/compiler/backend/{arduinoBackend,esp32Backend,additionalBackends}.ts` | All backends return `[]` from `validate()`; `validateBackendCapabilities()` (`registry.ts:114-194`) is unused in `compile()`. | Backend contract enforcement |
| V-10 | Medium | Confirmed | `store/usePanelStore.ts:220-239` | `dockPanel()` closes and re-adds the panel instead of moving it, destroying React component state on re-dock. | Dockview lifecycle |
| V-11 | Low | Confirmed | `lib/compiler/generator/arduinoGenerator.ts` | Unused legacy generator remains in `lib/compiler/`. | Legacy elimination |
| V-12 | Low | Confirmed | `lib/ir/{cppParser,layout}.ts` | Legacy C++ → Flow reverse parser remains referenced by `CodePanel.tsx:9-10`. | Legacy elimination |
| V-13 | Low | Confirmed | `lib/packages/packageLoader.ts:29-31` | Parallel legacy loader registers only `ultrasonic_hcsr04`. | Canonical registry |
| V-14 | Low | Potential Risk | `DockviewWorkspace.tsx`, `usePanelStore.ts`, `userFlowStore.ts`, `app/editor/page.tsx` | Panel visibility is triplicated across Dockview, `usePanelStore`, and `useFlowStore`; layout JSON is unversioned and only checks `getPanel('workspace')` on restore. | Single source of truth |
| V-15 | Low | Potential Risk | `lib/registry/boards/targets.ts:75-82`, `additionalBackends.ts:156` | `TARGET_GENERIC` defaults to `atmega328p` / `arduino_cpp` / `Serial.begin(9600)`. | No hidden AVR defaults |
| V-16 | Low | Potential Risk | `lib/compiler/ir/irBuilder.ts:80-91`, `compilerValidator.ts:115-125` | No duplicate explicit `instanceName` collision check for headless/imported graphs. | Deterministic collision-free symbols |

---

## 12. Unresolved Questions

1. **IR Pin Contract:** Should `IRProgram` store canonical board pin IDs (e.g., `D2`, `GPIO19`) exclusively, moving all `D<n>`/`GPIO<n>` stripping into target lowering or backend emission?
2. **Component `signal` Direction Convention:** Should `irBuilder.ts` invert its `digital_output` ↔ `INPUT` / `digital_input` ↔ `OUTPUT` mapping to match existing component definitions, or should component definitions declare MCU-side pin direction?
3. **Formal Library Dependency Schema:** Should `ComponentDependencies` add a structured `libraries` field (with PlatformIO/Arduino registry names & semver ranges) so `platformio.ini` and `sketch.yaml` are genuinely build-ready?
4. **`generic` Implementation Policy:** Should packages reject non-Arduino targets (`pico_sdk`, `esp32_idf`, `stm32_hal`) explicitly inside `resolvePackageImplementation()` instead of falling back to `generic`?
5. **Dual-expansion Refactor:** Can `GraphToASTCompiler` return its expanded graph so `compile.ts` stops running `expandComponentGraphs()` twice?
6. **Backend `validate()` Wiring:** Should `validateBackendCapabilities()` be wired into every backend's `validate()` method (or retired if `lowerIRForTarget()` owns all capability checks)?
7. **Dockview `dockPanel()` Strategy:** Should `dockPanel()` switch from `close()` + `addPanel()` to Dockview's `panel.api.moveTo(...)` to preserve React component state when re-docking?
8. **Legacy Reverse Parser:** Is C++ → Flow reverse sync (`lib/ir/cppParser.ts`, `lib/ir/layout.ts`) still part of the roadmap, or should it be rebuilt against the new IR?
9. **Real Toolchain CI:** Should a real PlatformIO / `arduino-cli` compile step be added to verify generated C++ beyond string assertions?

---

*Areas not exhaustively traced in this pass:* `lib/compiler/runtime/simulationEngine.ts`, `lib/compiler/analysis/relationshipBuilder.ts` internals, `lib/project/{projectManager,projectSchema,hardwareValidator}.ts`, `lib/compiler/parser/expressionParser.ts`, and `lib/ir/{cppParser,layout}.ts` internals.
