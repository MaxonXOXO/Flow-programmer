<div align="center">

  <img src="public/flowide.png" alt="Flow IDE Logo" width="128" />

  <h1>Flow IDE</h1>

  <p><strong>Open Source IDE for Visual Embedded Systems Programming &amp; Compilation</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Open%20Source-IDE-0ea5e9?style=for-the-badge" alt="Open Source IDE" />
    <img src="https://img.shields.io/github/actions/workflow/status/MaxonXOXO/Flow-programmer/ci.yml?branch=master&amp;label=CI&amp;style=for-the-badge" alt="CI Status" />
    <img src="https://img.shields.io/badge/License-MIT-10b981?style=for-the-badge" alt="MIT License" />
    <img src="https://img.shields.io/badge/Targets-3%20UI%20Boards%20(6%20Defs)-6366f1?style=for-the-badge" alt="3 UI Boards (6 definitions in repo)" />
    <img src="https://img.shields.io/badge/Packages-22%20Components-f59e0b?style=for-the-badge" alt="22 Component Packages" />
    <img src="https://img.shields.io/badge/TypeScript-Next.js%2016-111827?style=for-the-badge" alt="TypeScript and Next.js" />
  </p>

  <p>
    <a href="#-why-flow-ide">Why Flow IDE</a> ·
    <a href="#-highlighted-features">Features</a> ·
    <a href="#-flow-ide-in-action">Live Demos</a> ·
    <a href="#-architecture-at-a-glance">Architecture</a> ·
    <a href="docs/README.md">Documentation</a> ·
    <a href="#-quick-start">Quick Start</a> ·
    <a href="#-future-roadmap">Roadmap</a>
  </p>

  <br />

  <img src="docs/assets/01-hero-banner.png" alt="Flow IDE Hero Banner" width="100%" />

</div>

---

## 💡 Why Flow IDE?

There is a massive gap for **students, educators, and hobbyists** learning embedded systems. Even though tools like Arduino IDE exist, everything must be written by hand in C++. As a result, most beginners end up **copy-pasting code without reading or understanding it** — which erodes critical thinking and blocks anyone who struggles to read syntax-heavy code.

**Flow IDE closes that gap:**
- **Visualize logic &amp; hardware together** instead of staring at walls of boilerplate.
- **Edit, wire, and tweak details interactively** — see immediately which pin drives which sensor and how branches flow.
- **Generate fast, deterministic, syntax-error-free C++** — no hallucinations, no missing semicolons, and no mismatched pin modes.
- **Learn by inspecting real code** — every visual graph compiles to readable C++, and existing C++ can be reverse-parsed back into visual graphs so learners actually understand what their code does.

---

## 🎬 Flow IDE in Action

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <img src="docs/assets/demo-schema-wiring.gif" alt="Hardware Schema Wiring Demo" width="100%" /><br />
        <strong>1. Hardware Schema Wiring</strong><br />
        <sub>Connect real MCU pins to sensors &amp; actuators with capability validation.</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/assets/demo-flow-editor.gif" alt="Logic Flow Editor Demo" width="100%" /><br />
        <strong>2. Visual Logic Flow Editor</strong><br />
        <sub>Build loops, branches &amp; driver calls with explicit convergence.</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/assets/demo-simulation.gif" alt="Virtual Simulation Engine Demo" width="100%" /><br />
        <strong>3. Live Virtual Simulation</strong><br />
        <sub>Test sensors, servo angles &amp; serial telemetry before touching hardware.</sub>
      </td>
    </tr>
  </table>
</div>

---

## ✨ Highlighted Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🔌 Data-Driven Hardware Schema Designer</h3>
      <p>Visually wire physical electronics to canonical PCB definitions powered by <code>BoardNode</code>. Automatic semantic badges for <strong>PWM</strong>, <strong>ADC</strong>, <strong>DAC</strong>, <strong>I2C</strong>, <strong>SPI</strong>, <strong>UART</strong>, <strong>Power</strong>, and <strong>GND</strong>.</p>
      <p><sub>UI currently supports <strong>Arduino Uno</strong>, <strong>ESP32 DevKitC</strong>, and <strong>NodeMCU V2 (ESP8266)</strong>. Board and target definitions for <strong>Arduino Mega 2560</strong>, <strong>STM32 BluePill</strong>, and <strong>Raspberry Pi Pico (RP2040)</strong> also exist in the repo and are not yet enabled in the UI selector.</sub></p>
    </td>
    <td width="50%" valign="top">
      <h3>🔁 Logic Flowchart Editor &amp; Control Flow</h3>
      <p>Design embedded algorithms using clean visual nodes: <code>Start</code>, <code>End</code>, <code>GPIO</code>, <code>Delay</code>, <code>If / Else</code>, <code>For Loops</code>, <code>Variables</code>, <code>Assignments</code>, <code>Print</code>, and explicit <code>flow_converge</code> branch merges.</p>
      <p><sub>No missing semicolons, mismatched braces, or uninitialized loops.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔍 Whitebox Component Subflows</h3>
      <p><strong>No black-box libraries.</strong> Double-click any sensor or actuator to inspect its internal driver subflow (e.g., HC-SR04 trigger/echo pulse timing). Unlock to tweak offsets, filters, or timing per instance — saved locally inside your <code>.flow</code> project and revertible anytime.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🧠 Deterministic AST → Semantic → IR Compiler</h3>
      <p>A real, multi-stage compiler pipeline: <strong>Graph Normalization → Component Expansion → Universal AST → Relationship Analysis → Semantic Analyzer → Canonical IR → Target Lowering → C++ Backend</strong>.</p>
      <p><sub>Catches undefined variables, duplicate functions, void assignments, and invalid pin capabilities before upload.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Multi-Target C++ Code Generation</h3>
      <p>Pluggable <code>CompilerBackend</code> registry with active UI targets for <strong>Arduino AVR (Uno)</strong>, <strong>ESP32</strong> (with automatic <strong>LEDC PWM</strong> lowering), and <strong>ESP8266</strong> — plus in-repo backend/target definitions for <strong>Mega 2560</strong>, <strong>STM32</strong>, <strong>Raspberry Pi Pico SDK</strong>, and <strong>Generic C++</strong>, and automatic <code>platformio.ini</code> &amp; <code>sketch.yaml</code> build manifests.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🔄 Bidirectional Reverse Parsing (C++ → Graph)</h3>
      <p>Built-in C++ lexer, parser, target lifter, and component lifter convert existing Arduino/embedded C++ straight back into canonical IR, hardware schemas, flowcharts, and subflows via <code>decompile()</code>.</p>
      <p><sub>Edit in Monaco Editor and click <strong>Sync to Canvas</strong> to visualize any sketch.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🧪 Virtual Simulation Engine &amp; Live Telemetry</h3>
      <p>Step through execution in real time with animated active nodes, variable inspection, isolated peripheral mocks (sliders for distance, temperature, humidity), pin state readouts, and a live serial log monitor.</p>
    </td>
    <td width="50%" valign="top">
      <h3>📦 Portable <code>.flowpkg</code> &amp; <code>.flow</code> v2 Formats</h3>
      <p>Export any custom function as a shareable <code>.flowpkg.json</code> (<code>flowpkg@1</code>) package. Ships with <strong>22 built-in component packages</strong> (sensors, actuators, displays, motor drivers, wireless). Self-contained <code>.flow</code> v2 projects persist hardware, topology, and overrides.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎨 Dockable, Themeable Workspace</h3>
      <p>Built with <strong>Dockview</strong> floating/split panels, <strong>Monaco Editor</strong>, <strong>React Flow</strong>, keyboard shortcuts, and <strong>YAML-backed preferences</strong> — complete with sleek Dark Mode and Crisp Light Mode.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ Explicit Diagnostics &amp; Zero Silent Fallbacks</h3>
      <p>Every compiler stage returns typed <code>CompilerDiagnostic</code> objects with severity, stage, machine-readable code, hint, and exact source node/pin ID — making debugging effortless for students and educators.</p>
    </td>
  </tr>
</table>

---

## 📸 Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/02-project-launchpad.png" alt="Flow IDE Project Launchpad" width="100%" /><br />
      <strong>Project Launchpad &amp; Board Selection</strong>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/03-hardware-schema.png" alt="Hardware Schema Designer" width="100%" /><br />
      <strong>Hardware Schema Designer (Arduino Uno)</strong>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/04-logic-flow-editor.png" alt="Logic Flow Editor" width="100%" /><br />
      <strong>Logic Flow Editor with Explicit Branch Merge</strong>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/05-subflow-inspector.png" alt="Subflow Inspector" width="100%" /><br />
      <strong>Whitebox Subflow Inspector (HC-SR04 Driver)</strong>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/06-compiler-monaco.png" alt="Compiler and Monaco Editor" width="100%" /><br />
      <strong>Universal AST Compiler &amp; Monaco Editor</strong>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/07-virtual-simulation.png" alt="Virtual Simulation Engine" width="100%" /><br />
      <strong>Virtual Simulation Engine &amp; Serial Monitor</strong>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/assets/08-light-theme-esp32.png" alt="Light Theme ESP32 Workspace" width="85%" /><br />
      <strong>Crisp Light Theme &amp; Dockview Workspace (ESP32 DevKitC)</strong>
    </td>
  </tr>
</table>

---

## 🏗️ Architecture at a Glance

```mermaid
flowchart LR
    subgraph Input["Visual Workspace"]
        S["Hardware Schema<br/>(Board + Wiring)"]
        F["Logic Flowchart<br/>(Nodes + Subflows)"]
    end
    subgraph Pipeline["Deterministic Compiler Pipeline"]
        AST["Universal AST"]
        SEM["Semantic Analyzer<br/>&amp; Pin Checks"]
        IR["Canonical IR &amp;<br/>Target Lowering"]
        GEN["Modular C++ Backend<br/>&amp; Build Manifest"]
    end
    REV["Reverse Parser<br/>decompile()"]

    S --> AST
    F --> AST
    AST --> SEM --> IR --> GEN
    GEN --> REV
    REV --> S
    REV --> F
```

### Supported Boards &amp; Targets

| Board | MCU | Architecture | Backend Target | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Arduino Uno** | ATmega328P | AVR (8-bit) | `arduino_uno` | Supported in UI |
| **ESP32 DevKitC** | ESP32-WROOM-32 | Xtensa LX6 Dual-Core | `esp32_arduino` | Supported in UI |
| **NodeMCU V2** | ESP8266EX | Tensilica LX106 | `esp8266_arduino` | Supported in UI |
| **Arduino Mega 2560** | ATmega2560 | AVR (8-bit) | `arduino_mega` | Repo definition only (not in UI yet) |
| **STM32 BluePill** | STM32F103C8T6 | ARM Cortex-M3 | `stm32_arduino` | Repo definition only (not in UI yet) |
| **Raspberry Pi Pico** | RP2040 | Dual ARM Cortex-M0+ | `pico_sdk` | Repo definition only (not in UI yet) |

---

## 📚 Documentation

Full technical documentation lives in [`docs/`](docs/README.md):

| Guide | Description |
| :--- | :--- |
| **[Documentation Hub](docs/README.md)** | Complete index and mental model |
| **[Architecture Overview](docs/ARCHITECTURE.md)** | System design, repository map, hardware contracts &amp; diagnostics |
| **[Compiler Pipeline](docs/COMPILER_PIPELINE.md)** | Deep dive into Universal AST, `SemanticAnalyzer`, Symbol Table, IR &amp; target lowering |
| **[Code Generation &amp; Backends](docs/CODE_GENERATION.md)** | Pluggable backends, dependency resolution, build manifests &amp; adding targets |
| **[Reverse Parsing (C++ → Graph)](docs/REVERSE_PARSING.md)** | C++ lexer/parser, target &amp; component lifters, and graph synthesis |
| **[`flowpkg` &amp; Component Packages](docs/FLOWPKG_AND_PACKAGES.md)** | `.flowpkg.json` (`flowpkg@1`), 22 built-in packages &amp; subflow overrides |
| **[Extending &amp; Contributing](docs/CONTRIBUTING_AND_EXTENDING.md)** | Add boards, components, backends, and run verification tests |

---

## 🚀 Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) v18 or later
- `npm`, `pnpm`, or `yarn`

### Run Locally

```bash
git clone https://github.com/MaxonXOXO/Flow-programmer.git
cd Flow-programmer
npm install
npm run dev
```

Open **`http://localhost:3000`** in your browser to launch Flow IDE.

### Verify &amp; Typecheck

```bash
npx tsc --noEmit
npm test
```

---

## 🗺️ Future Roadmap

- [x] **Core Platform**: Hardware Schema Designer, Logic Flow Editor, Whitebox Subflow Overrides, Virtual Simulation Engine
- [x] **Compiler &amp; Reverse Pipeline**: Universal AST, Semantic Analyzer, Canonical IR, Target Lowering, Bidirectional C++ Sync (`decompile()`)
- [x] **Active UI Targets**: Arduino Uno, ESP32 (LEDC PWM), and NodeMCU V2 (ESP8266)
- [ ] **Enable Remaining In-Repo Targets**: Wire up and test Arduino Mega 2560, STM32 BluePill, and Raspberry Pi Pico (RP2040) in the UI selector and hardware assets
- [ ] **Dedicated Windows Desktop App**: Native installer with bundled toolchain discovery, USB/serial flashing, and offline project management
- [ ] **Dedicated macOS Desktop App**: Native Apple Silicon &amp; Intel `.dmg` build with seamless serial port &amp; Arduino CLI integration
- [ ] **Linux Desktop Packaging**: AppImage / `.deb` releases for classrooms and labs
- [ ] **Expanded Embedded Frameworks**: Native ESP-IDF, STM32 HAL, and Zephyr RTOS codegen backends
- [ ] **Live Hardware Debugging &amp; Serial Plotter**: Real-time waveform graphing and bidirectional board telemetry
- [ ] **Community `.flowpkg` Package Registry**: Browse, share, and install educator-verified sensors and reusable subflows
- [ ] **Classroom &amp; Curriculum Mode**: Guided interactive labs and step-by-step embedded electronics lessons
- [ ] **More Features**: Expanded sensor/actuator catalog, collaborative project sharing, and automated wiring hints

---

## 🤝 Contributing

Contributions are welcome! Check out **[Extending &amp; Contributing](docs/CONTRIBUTING_AND_EXTENDING.md)** to learn how to add boards, component packages, or compiler backends.

## 📄 License

Flow IDE is open source software licensed under the **MIT License**.
