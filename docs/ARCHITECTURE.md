# Flow IDE Architecture Overview

Flow IDE is an **open source visual IDE and multi-target compiler** built for students, educators, and embedded systems hobbyists. Instead of asking beginners to fight missing semicolons or blindly copy-paste opaque code, Flow IDE pairs a **visual hardware schema**, a **logic flowchart editor**, a **deterministic compiler pipeline**, and a **live simulator** in a single workspace.

---

## Core Design Principles

1. **Zero Hidden Magic (Whitebox Hardware)**  
   Every sensor and actuator in Flow IDE is backed by a readable component package and an inspectable driver subflow. Learners can double-click a component like an ultrasonic sensor (`HC-SR04`) to see the exact `digitalWrite`, `delayMicroseconds`, and `pulseIn` logic inside — and even unlock and customize it per instance.

2. **Explicit Hardware Contracts (No Silent Fallbacks)**  
   Projects explicitly declare `{ boardId, targetId }` in the `.flow` (v2) project schema. The compiler validates every pin capability (`digital_in`, `digital_out`, `analog_in`, `pwm`, `dac`, `i2c`, `spi`, `uart`) against the canonical board definition and emits structured diagnostics rather than guessing.

3. **Deterministic, Target-Agnostic Compilation**  
   Logic graphs never emit raw string-concatenated C++ directly. Everything flows through a clean pipeline: **Graph → Universal AST → Semantic Analyzer → Canonical IR → Target Lowering → Modular Backend**.

4. **Bidirectional Visual ↔ Code Workflow**  
   Because both forward compilation (`compile()`) and reverse parsing (`decompile()`) meet at the canonical `IRProgram`, Flow IDE supports viewing generated C++, tweaking code in Monaco Editor, and syncing C++ back to visual nodes.

---

## High-Level System Architecture

```mermaid
flowchart TB
    subgraph UI["Frontend Workspace (Next.js + React + Dockview)"]
        Schema["Hardware Schema Canvas<br/>(BoardNode + ComponentNode)"]
        Flow["Logic Flow Editor<br/>(React Flow)"]
        Subflow["Subflow Inspector<br/>(Whitebox Overrides)"]
        Monaco["Code Panel<br/>(Monaco Editor)"]
        Sim["Virtual Simulation Panel<br/>(Live Telemetry &amp; Serial)"]
    end

    subgraph State["Client State (Zustand)"]
        Store["userFlowStore<br/>(Graphs, Hardware, Overrides, History)"]
        Settings["useSettingsStore<br/>(YAML Preferences)"]
        SimStore["useSimulationStore<br/>(Pin &amp; Peripheral State)"]
    end

    subgraph Core["Compiler &amp; Runtime Core (lib/)"]
        Fwd["compile()<br/>lib/compiler/api/compile.ts"]
        Rev["decompile()<br/>lib/compiler/api/decompile.ts"]
        Pkg["flowpkg IO &amp; Packages<br/>lib/packages/ · flow-packages/"]
        Reg["Hardware &amp; Component Registry<br/>lib/registry/"]
        SimEng["SimulationEngine<br/>lib/compiler/runtime/simulationEngine.ts"]
    end

    UI <--> State
    Store --> Fwd
    Monaco --> Rev
    Rev --> Store
    Fwd --> Monaco
    Fwd --> SimEng
    SimEng <--> SimStore
    Reg --> Fwd
    Reg --> Rev
    Pkg --> Store
    Pkg --> Fwd
```

---

## Repository Layout

```text
Flow/
├── app/
│   ├── page.tsx                 # Welcome launchpad & hardware selection
│   ├── editor/page.tsx          # Main Dockview IDE workspace
│   └── api/
│       ├── verify/route.ts      # Server-side Arduino CLI verification endpoint
│       └── upload/route.ts      # Board flashing / upload endpoint
├── components/
│   ├── editor/                  # TopBar, ActivityBar, FlowCanvas, CodePanel,
│   │                            # PropertiesPanel, ReverseParsePanel, SimulationPanel
│   ├── nodes/                   # Flowchart execution nodes (BaseNode)
│   ├── schema/                  # BoardNode (PCB renderer), ComponentNode, SchemaCanvas
│   └── settings/                # PreferencesModal & YAML-backed settings categories
├── flow-packages/               # 22 built-in canonical component definitions (*.flow.json)
├── lib/
│   ├── compiler/
│   │   ├── api/                 # Stateless public compile() & decompile() entrypoints
│   │   ├── analysis/            # Program relationship model & unread-variable diagnostics
│   │   ├── ast/                 # Universal AST node definitions
│   │   ├── backend/             # CompilerBackend interface, registry, AVR/ESP/STM32/RP2040
│   │   ├── build/               # ProjectBuildManifest (platformio.ini, sketch.yaml)
│   │   ├── dependencies/        # Centralized library/header resolver
│   │   ├── diagnostics/         # Structured compiler diagnostics (stage, code, source)
│   │   ├── flow/                # Flow control normalization & branch convergence
│   │   ├── ir/                  # Canonical IR types, irBuilder, target lowering
│   │   ├── packages/            # Package contract, resolver, validator, component expander
│   │   ├── parser/              # GraphToASTCompiler, expressionParser, nodeNormalizer
│   │   ├── reverse/             # C++ lexer/parser, target/component lifters, irToGraph
│   │   ├── runtime/             # Virtual SimulationEngine
│   │   ├── semantic/            # SemanticAnalyzer (scopes, types, pin capability checks)
│   │   ├── symbols/             # Lexical SymbolTable
│   │   └── validators/          # Schematic & semantic CompilerValidator
│   ├── packages/                # .flowpkg.json (flowpkg@1) import/export & instantiation
│   ├── project/                 # .flow (v2) project schema, ProjectManager, HardwareValidator
│   ├── registry/
│   │   ├── boards/              # Canonical boards (Uno, Mega, ESP32, NodeMCU, STM32, Pico)
│   │   └── components/          # Built-in sensor & actuator metadata/icon registries
│   └── settings/                # Default settings, YAML serialization, theme applier
├── store/                       # Zustand stores (flow, panels, settings, simulation)
├── docs/                        # Technical documentation & media assets
└── tests/                       # Vitest test suites, golden codegen snapshots & regression scripts
```

---

## Supported Hardware Targets

Flow IDE ships with canonical definitions for **6 microcontroller boards** spanning **4 CPU architectures**:

| Board | MCU | Architecture | Default Target |
| :--- | :--- | :--- | :--- |
| **Arduino Uno** | ATmega328P | AVR (8-bit) | `arduino_uno` |
| **Arduino Mega 2560** | ATmega2560 | AVR (8-bit) | `arduino_mega` |
| **ESP32 DevKitC** | ESP32-WROOM-32 | Xtensa LX6 Dual-Core | `esp32_arduino` |
| **NodeMCU V2** | ESP8266EX | Tensilica LX106 | `esp8266_arduino` |
| **STM32 BluePill** | STM32F103C8T6 | ARM Cortex-M3 | `stm32_arduino` |
| **Raspberry Pi Pico** | RP2040 | Dual ARM Cortex-M0+ | `pico_sdk` |

Pin definitions are stored in `lib/registry/boards/` with explicit capability flags so the IDE, schema canvas, semantic analyzer, and IR lowerer all agree on a single source of truth.

---

## Structured Diagnostics

Every stage of the compiler emits typed `CompilerDiagnostic` objects containing:
- `stage`: `'hardware' | 'flow' | 'expansion' | 'ast' | 'analysis' | 'semantic' | 'lowering' | 'dependencies' | 'backend' | 'reverse'`
- `severity`: `'error' | 'warning' | 'info'`
- `code`: Machine-readable identifier (e.g., `SEMANTIC_PIN_NO_PWM`, `LOWERING_ESP32_LEDC_PWM`)
- `message` & optional `hint`
- `source`: `{ nodeId?, componentId?, packageId?, pinId? }` so the UI can highlight the exact offending node or pin on the canvas.

---

## Next Steps

- Dive into every stage of `compile()` in **[Compiler Pipeline](COMPILER_PIPELINE.md)**.
- Explore code emission in **[Code Generation & Backends](CODE_GENERATION.md)**.
- Learn how C++ converts back into visual graphs in **[Reverse Parsing](REVERSE_PARSING.md)**.
