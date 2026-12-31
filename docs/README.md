<div align="center">
  <img src="../public/flowide.png" alt="Flow IDE Logo" width="72" />
  <h1>Flow IDE Documentation</h1>
  <p><strong>Open Source Visual IDE &amp; Compiler for Embedded Systems</strong></p>
</div>

Welcome to the official **Flow IDE** technical documentation. Whether you are a student building your first blinking LED, an educator designing a microcontroller curriculum, or a contributor extending the compiler pipeline, these guides explain how every piece of Flow IDE works under the hood.

---

## Documentation Map

| Guide | What You Will Learn |
| :--- | :--- |
| **[Architecture Overview](ARCHITECTURE.md)** | High-level system design, end-to-end compilation & simulation flow, explicit hardware contracts, and repository structure. |
| **[Compiler Pipeline (AST, Semantic Parser & IR)](COMPILER_PIPELINE.md)** | Every stage of `compile()`: graph normalization, component expansion, Universal AST, `SemanticAnalyzer`, symbol table, canonical `IRProgram`, and target lowering (e.g., ESP32 LEDC PWM). |
| **[Code Generation & Backends](CODE_GENERATION.md)** | Pluggable `CompilerBackend` registry, supported targets (AVR, ESP32, ESP8266, STM32, RP2040, Generic C++), dependency resolution, and build manifests (`platformio.ini`, `sketch.yaml`). |
| **[Reverse Parsing (C++ → Graph)](REVERSE_PARSING.md)** | How `decompile()` turns hand-written Arduino/embedded C++ back into canonical IR, hardware schemas, flowcharts, and subflows. |
| **[`flowpkg` & Component Packages](FLOWPKG_AND_PACKAGES.md)** | The `.flowpkg.json` (`flowpkg@1`) reusable function format, the 22 built-in sensor/actuator packages, and whitebox subflow overrides. |
| **[Extending & Contributing](CONTRIBUTING_AND_EXTENDING.md)** | Step-by-step recipes for adding a new microcontroller board, component package, compiler backend, or running the test suite. |

---

## Quick Mental Model

Flow IDE bridges **visual thinking** and **real embedded C++** without hiding how hardware works:

```mermaid
flowchart LR
    A["Hardware Schema<br/>(Board + Wiring)"] --> C["compile()"]
    B["Logic Flowchart<br/>(Nodes + Edges)"] --> C
    C --> D["Universal AST"]
    D --> E["Semantic Analysis<br/>&amp; Pin Checks"]
    E --> F["Canonical IR<br/>&amp; Target Lowering"]
    F --> G["Target C++ &amp;<br/>Build Manifest"]
    G --> H["decompile()<br/>Reverse Parser"]
    H --> A
    H --> B
```

Every visual graph produces deterministic, readable, syntax-error-free C++ — and editing that C++ can be reverse-parsed back into the visual workspace.

---

## Internal Design Records

For historical engineering audits and architecture decision records already tracked in this repository, see:
- [`ADR/ADR 001.md`](../ADR/ADR%20001.md) — Core Compiler & Architecture Decision Record
- [`docs/FLOW_IDE_MASTER_AUDIT.md`](FLOW_IDE_MASTER_AUDIT.md) — Master Audit Reference
- [`docs/CANONICAL_NODE_ARCHITECTURE_AUDIT.md`](CANONICAL_NODE_ARCHITECTURE_AUDIT.md) — Canonical Node Architecture Audit
- [`docs/PREFERENCES_AUDIT.md`](PREFERENCES_AUDIT.md) — Preferences & Settings Audit
