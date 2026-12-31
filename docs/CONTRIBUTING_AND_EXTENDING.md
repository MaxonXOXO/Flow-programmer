# Extending & Contributing to Flow IDE

Flow IDE is designed to be modular and easy to extend — whether you want to add a new microcontroller board, contribute a sensor package, add a compiler target, or run the automated verification suites.

---

## Local Development Setup

```bash
git clone https://github.com/MaxonXOXO/Flow-programmer.git
cd Flow-programmer
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Common Extension Recipes

### 1. Add a New Microcontroller Board
1. Create a board definition in `lib/registry/boards/<board_id>.ts` describing its MCU, architecture, pin headers, and per-pin capability flags (`digital_in`, `digital_out`, `analog_in`, `pwm`, `dac`, `i2c`, `spi`, `uart`, `power`, `ground`).
2. Register the board in `lib/registry/boards/index.ts`.
3. Map its target profile in `lib/compiler/build/manifest.ts`.

The generic `BoardNode` PCB renderer, `SemanticAnalyzer`, and `lowerIRForTarget()` automatically pick up the new board definition with zero UI duplication.

### 2. Add a New Sensor or Actuator Package
1. Add a canonical JSON manifest in `flow-packages/<package_id>.flow.json` specifying pins, params, dependencies, and optional driver subflow graph.
2. Add metadata/icon registration under `lib/registry/components/sensors/` or `lib/registry/components/actuators/`.
3. Export it in `lib/registry/components/index.ts`.

### 3. Add a Custom Function Package (`.flowpkg.json`)
No TypeScript required! Build the function inside Flow IDE using visual nodes, then export it as a `.flowpkg.json` (`flowpkg@1`) file to share or re-import in any project.

### 4. Add a New Compiler Backend
See the 3-step guide in **[Code Generation & Backends](CODE_GENERATION.md#how-to-add-a-new-compiler-backend)**.

---

## Running Verification & Type Checks

Flow IDE includes automated verification suites under `scratch/` covering the compiler pipeline, hardware contracts, reverse compiler, package resolver, simulation engine, and subflow overrides:

```bash
# TypeScript type check
npx tsc --noEmit

# Core compiler & architecture tests
npx tsx scratch/test-adr001-core-stack.ts
npx tsx scratch/test-compiler.ts
npx tsx scratch/test-compiler-hardening.ts
npx tsx scratch/test-reverse-compiler.ts
npx tsx scratch/test-target-aware-backends.ts
npx tsx scratch/test-simulation-engine.ts

# Hardware & project contract tests
npx tsx scratch/test-canonical-hardware-model.ts
npx tsx scratch/test-project-hardware-contract.ts
npx tsx scratch/test-generic-board-renderer.ts
npx tsx scratch/test-project-manager.ts

# Packages & subflows
npx tsx scratch/test-canonical-package-contract.ts
npx tsx scratch/test-package-resolver-hardening.ts
npx tsx scratch/test-subflow-override-lifecycle.ts
npx tsx scratch/test-subflow-override-persistence.ts

# Optional: Arduino CLI verification (if arduino-cli is installed)
npm run test:arduino-cli
```

---

## Contributing Guidelines

- Keep compiler changes deterministic and stateless inside `lib/compiler/`.
- Prefer emitting structured `CompilerDiagnostic` entries over silent fallbacks or swallowed errors.
- Avoid mentioning third-party sponsorship or external grant programs in source code or documentation.
- Run `npx tsc --noEmit` and relevant `scratch/` tests before opening a pull request.
