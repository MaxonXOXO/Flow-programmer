# Compiler Pipeline: AST, Semantic Parser & IR

Flow IDE's compiler entrypoint is the stateless, deterministic function `compile(request: CompileRequest): CompileResult` in [`lib/compiler/api/compile.ts`](../lib/compiler/api/compile.ts). It transforms a visual hardware schema + logic flowchart into verified, target-specific C++ code and a ready-to-build manifest.

---

## Pipeline Overview

```mermaid
flowchart TD
    S1["1. Hardware Contract Resolution<br/>resolveHardwareContractDetailed()"] --> S2["2. Normalization, Component Expansion &amp; AST<br/>GraphToASTCompiler.compile()"]
    S2 --> S3["3. Program Relationship Analysis<br/>buildProgramRelationshipModel()"]
    S3 --> S4["4. Semantic &amp; Schematic Validation<br/>CompilerValidator + SemanticAnalyzer"]
    S4 --> S5["5. Explicit IR Construction<br/>buildIR()"]
    S5 --> S6["6. Target-Specific IR Lowering<br/>lowerIRForTarget()"]
    S6 --> S7["7. Central Dependency Resolution<br/>resolveDependencies()"]
    S7 --> S8["8. Backend Validation &amp; Codegen<br/>backend.generateFromIR()"]
    S8 --> S9["9. Build Manifest Generation<br/>generateBuildManifest()"]
```

---

## Stage 1 — Explicit Hardware Contract Resolution

Before any graph is parsed, `resolveHardwareContractDetailed(boardId, targetId)` validates the project's hardware declaration against `lib/registry/boards/`.

- **Zero silent fallback:** If a board or target ID is missing or incompatible, compilation stops immediately with an explicit `hardware` error diagnostic.
- Legacy v1 project files trigger a `PROJECT_VERSION_LEGACY` warning if `project.version < 2`.

---

## Stage 2 — Normalization, Component Expansion & Universal AST

Implemented in `lib/compiler/parser/` (`graphParser.ts`, `nodeNormalizer.ts`, `expressionParser.ts`) and `lib/compiler/packages/` (`componentExpander.ts`).

1. **Graph Cloning & Normalization:** Nodes and edges are deep-cloned so compilation never mutates editor state. `nodeNormalizer.ts` resolves legacy or alias node types into canonical forms.
2. **Component Expansion:** High-level peripheral nodes (e.g., ultrasonic sensor read) are resolved through `packageResolver.ts` and expanded using either the canonical package template or the project's **instance-scoped subflow override**.
3. **Flow Control Validation:** Explicit branch merging (`flow_converge`), `If / Else` branches, and `For` loops are validated in `lib/compiler/flow/flowControl.ts`.
4. **Universal AST Synthesis:** Produces a target-agnostic `ProgramNode` defined in [`lib/compiler/ast/ast.ts`](../lib/compiler/ast/ast.ts).

### Universal AST Node Types (`lib/compiler/ast/ast.ts`)

Every AST node carries an optional `nodeId` linking it back to the exact visual canvas node for error highlighting and debugging.

| Category | AST Node Kinds |
| :--- | :--- |
| **Root** | `Program`, `FunctionDeclaration` |
| **Statements** | `BlockStatement`, `VariableDeclaration`, `Assignment`, `IfStatement`, `ForLoop`, `ReturnStatement`, `PeripheralOp`, `ExpressionStatement` |
| **Expressions** | `Literal`, `Identifier`, `BinaryExpression`, `UnaryExpression`, `CallExpression` |

```ts
// Example: PeripheralOp AST node (preserves high-level intent before lowering)
export interface PeripheralOpNode extends BaseASTNode {
  kind: 'PeripheralOp';
  instanceName: string;
  packageId: string;
  op: string;
  arguments: ExpressionNode[];
  assignTo?: string;
  varType?: string;
}
```

---

## Stage 3 — Program Relationship Model Analysis

Implemented in `lib/compiler/analysis/`. Reuses the expanded graph from Stage 2 to inspect data flow across nodes and subflows — detecting issues like unused/unread variable definitions (e.g., reading DHT11 temperature into a variable that is never referenced downstream) and surfacing helpful warnings in the Code Panel.

---

## Stage 4 — Semantic Analyzer & Symbol Table

Implemented in [`lib/compiler/semantic/semanticAnalyzer.ts`](../lib/compiler/semantic/semanticAnalyzer.ts), [`lib/compiler/symbols/symbolTable.ts`](../lib/compiler/symbols/symbolTable.ts), and [`lib/compiler/validators/compilerValidator.ts`](../lib/compiler/validators/compilerValidator.ts).

`SemanticAnalyzer` performs a **two-pass lexical analysis** against a hierarchical `SymbolTable` (`global`, `function`, `loop`, and block scopes):

1. **Standard Library Registration:** Pre-registers built-in embedded functions (`Serial.print`, `Serial.println`, `Serial.parseInt`, `delay`, `delayMicroseconds`, `pinMode`, `digitalWrite`, `digitalRead`, `analogRead`, `analogWrite`, `pulseIn`, `tone`, `noTone`) and hardware constants (`HIGH`, `LOW`, `INPUT`, `OUTPUT`, `INPUT_PULLUP`, `LED_BUILTIN`).
2. **Pass 1 (Declarations):** Registers all `FunctionDeclaration` symbols in the global scope, catching duplicate function definitions (`SEMANTIC_DUPLICATE_FUNCTION`).
3. **Pass 2 (Statements & Expressions):**
   - Catches **undefined variables** (`SEMANTIC_UNDEFINED_VARIABLE`) and **redeclarations** (`SEMANTIC_REDECLARATION`).
   - Catches **undefined functions** (`SEMANTIC_UNDEFINED_FUNCTION`) and **argument count mismatches** (`SEMANTIC_ARGUMENT_COUNT_MISMATCH`).
   - Validates **return paths** (`SEMANTIC_MISSING_RETURN`, `SEMANTIC_VOID_RETURN_VALUE`, `SEMANTIC_VOID_ASSIGNMENT`).
   - Performs **target-aware pin capability checks** against the active board definition:
     - `analogRead(pin)` → requires `analog` or `analog_in` (`SEMANTIC_PIN_NO_ANALOG`)
     - `analogWrite(pin, val)` → requires `pwm` or `dac` (`SEMANTIC_PIN_NO_PWM`)
     - `digitalWrite` / `tone` / `noTone` → requires `digital_out` (`SEMANTIC_PIN_NO_DIGITAL_OUTPUT`)
     - `digitalRead` / `pulseIn` → requires `digital_in` (`SEMANTIC_PIN_NO_DIGITAL_INPUT`)

Students get clear, human-readable diagnostics tied directly to the node and pin — before they ever touch a hardware compiler.

---

## Stage 5 — Canonical Intermediate Representation (IR)

Implemented in `lib/compiler/ir/` (`types.ts` and `irBuilder.ts`).

The `IRProgram` separates **program intent** from **target C++ syntax**. It explicitly splits execution into `setup`, `loop`, and user `functions`, alongside resolved `components` and `pinBindings`:

```ts
export interface IRProgram {
  hardware: ResolvedHardwareContract;
  components: IRComponentInstance[];
  pinBindings: IRPinBinding[];
  functions: IRFunction[];
  setup: IRStatement[];
  loop: IRStatement[];
  diagnostics?: CompilerDiagnostic[];
}
```

### IR Statement & Expression Kinds

- **Statements (`IRStatement`):** `VarDecl`, `Assign`, `PinMode`, `DigitalWrite`, `AnalogWrite`, `Delay`, `SerialPrint`, `PeripheralOp`, `If`, `For`, `Return`, `Expr`
- **Expressions (`IRExpression`):** `Literal`, `Var`, `DigitalRead`, `AnalogRead`, `PulseIn`, `SerialReadInt`, `Binary`, `Unary`, `Call`

---

## Stage 6 — Target-Specific IR Lowering

Implemented in [`lib/compiler/ir/lowering.ts`](../lib/compiler/ir/lowering.ts).

`lowerIRForTarget(ir, targetDef)` adapts the target-independent `IRProgram` into a `LoweredIRProgram` tailored for the exact microcontroller target:

- **Pin formatting:** Converts logical names (`D9`, `GPIO13`) to target-appropriate identifiers based on architecture.
- **Template interpolation & placeholder validation:** Interpolates `$instanceName`, `$trig`, `$echo`, and component parameters inside package `globals` and `setup` statements, emitting explicit errors if any required placeholder remains unresolved.
- **Bus & capability checks:** Verifies required headers against target capabilities (`Wire.h` → I2C, `SPI.h` → SPI, `WiFi.h` → WiFi, `BLEDevice.h` → BLE, `EEPROM.h` → warning if unsupported).
- **ESP32 LEDC PWM lowering:** Automatically lowers `AnalogWrite` nodes on ESP32 targets into deterministic `ledcSetup(channel, 5000, 8)`, `ledcAttachPin(pin, channel)`, and `ledcWrite(channel, value)` calls (enforcing the 16-channel hardware limit with `LOWERING_LEDC_CHANNELS_EXHAUSTED`).
- **Redundant `pinMode` elimination:** Drops duplicate `pinMode()` statements already emitted by component initialization or ESP32 LEDC attachment.
- **Native target guards:** Reports errors if Arduino-only helpers like `pulseIn()` or `tone()` are used on non-Arduino native targets such as Pico SDK.

---

## Stages 7–9 — Dependencies, Codegen & Build Manifest

After lowering, `compile()` passes the `LoweredIRProgram` through:
1. **`resolveDependencies()`** (`lib/compiler/dependencies/`) — deduplicates required `#include` headers and external library specifications.
2. **`backend.generateFromIR()`** (`lib/compiler/backend/`) — emits formatted, target-specific C++ source code.
3. **`generateBuildManifest()`** (`lib/compiler/build/manifest.ts`) — produces build artifacts including `platformio.ini` / `sketch.yaml` metadata, FQBN, compiler binary, upload protocol, and monitor baud rate.

For full details on Stages 7–9, continue to **[Code Generation & Backends](CODE_GENERATION.md)**.
